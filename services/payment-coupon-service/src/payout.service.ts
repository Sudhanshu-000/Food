import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type { PayoutRequestInput } from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  encryptSecret,
  PrismaService,
  randomIdSuffix,
  round2,
  sendNotification,
  toNumber,
  type GatewayUser,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import { WalletService } from './wallet.service';

@Injectable()
export class PayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletService,
  ) {}

  async requestPayout(user: GatewayUser, input: PayoutRequestInput) {
    const amount = round2(input.amount);
    if (user.role !== 'SELLER' && user.role !== 'DELIVERY_PARTNER') {
      throw ApiException.forbidden('FORBIDDEN', 'Only sellers and delivery partners can request payouts');
    }
    if (input.method === 'UPI' && !input.upiId) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'UPI ID is required for UPI payouts');
    }
    if (input.method === 'BANK_TRANSFER' && (!input.bankAccountNumber || !input.bankIfsc)) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Bank account number and IFSC are required');
    }

    const wallet = await this.wallets.getBalance(user.id);
    if (wallet.isFrozen) throw ApiException.badRequest('WALLET_FROZEN', 'Your wallet is frozen. Please contact support.');
    if (wallet.balance < amount) {
      throw ApiException.badRequest('INSUFFICIENT_BALANCE', 'Insufficient wallet balance for this payout', {
        balance: wallet.balance,
        requested: amount,
      });
    }

    const requestNumber = `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomIdSuffix(3)}`;
    const payout = await this.prisma.payoutRequest.create({
      data: {
        requestNumber,
        userId: user.id,
        role: user.role,
        amount: new Prisma.Decimal(amount),
        method: input.method,
        upiIdEncrypted: input.upiId ? encryptSecret(input.upiId) : null,
        bankAccountEncrypted: input.bankAccountNumber ? encryptSecret(input.bankAccountNumber) : null,
        bankIfscEncrypted: input.bankIfsc ? encryptSecret(input.bankIfsc.toUpperCase()) : null,
        remarks: null,
      },
    });

    try {
      await this.wallets.debit({
        userId: user.id,
        category: 'PAYOUT',
        amount,
        description: `Payout request ${requestNumber} placed on hold`,
        payoutRequestId: payout.id,
        idempotencyKey: `payout:hold:${payout.id}`,
      });
    } catch (error) {
      await this.prisma.payoutRequest.delete({ where: { id: payout.id } }).catch(() => undefined);
      throw error;
    }

    await sendNotification(this.prisma, {
      userId: user.id,
      type: 'PAYMENT',
      title: 'Payout request submitted',
      body: `Your payout request ${requestNumber} for â‚¹${amount.toFixed(2)} is being reviewed.`,
      data: { payoutRequestId: payout.id },
    });

    return {
      id: payout.id,
      requestNumber: payout.requestNumber,
      amount,
      method: payout.method,
      status: payout.status,
      createdAt: payout.createdAt,
    };
  }

  async listMine(userId: string, page: number, limit: number): Promise<Paginated<unknown>> {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payoutRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.payoutRequest.count({ where }),
    ]);
    return buildPaginated(items.map((p) => this.serialize(p)), total, page, limit);
  }

  async adminList(query: { status?: string; page: number; limit: number }): Promise<Paginated<unknown>> {
    const where: Prisma.PayoutRequestWhereInput = {};
    if (query.status) where.status = query.status as Prisma.EnumPayoutStatusFilter['equals'];
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payoutRequest.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { user: { select: { id: true, name: true, phone: true, email: true, role: true } } },
      }),
      this.prisma.payoutRequest.count({ where }),
    ]);
    const mapped = items.map((p) => ({
      ...this.serialize(p),
      user: p.user,
      hasUpiDetails: Boolean(p.upiIdEncrypted),
      hasBankDetails: Boolean(p.bankAccountEncrypted),
    }));
    return buildPaginated(mapped, total, query.page, query.limit);
  }

  async decide(
    adminId: string,
    payoutId: string,
    input: { decision: 'APPROVE' | 'REJECT' | 'MARK_PAID'; remarks?: string; utrNumber?: string },
  ) {
    const payout = await this.prisma.payoutRequest.findUnique({ where: { id: payoutId } });
    if (!payout) throw ApiException.notFound('NOT_FOUND', 'Payout request not found');

    if (input.decision === 'APPROVE') {
      if (payout.status !== 'PENDING') {
        throw ApiException.conflict('INVALID_STATE', `Cannot approve a payout in ${payout.status} state`);
      }
      const updated = await this.prisma.payoutRequest.update({
        where: { id: payoutId },
        data: { status: 'PROCESSING', processedById: adminId, remarks: input.remarks ?? payout.remarks },
      });
      await sendNotification(this.prisma, {
        userId: payout.userId,
        type: 'PAYMENT',
        title: 'Payout approved',
        body: `Your payout ${payout.requestNumber} for â‚¹${toNumber(payout.amount).toFixed(2)} is being processed.`,
        data: { payoutRequestId: payout.id },
      });
      return this.serialize(updated);
    }

    if (input.decision === 'MARK_PAID') {
      if (payout.status !== 'PENDING' && payout.status !== 'PROCESSING') {
        throw ApiException.conflict('INVALID_STATE', `Cannot mark a payout in ${payout.status} state as paid`);
      }
      if (!input.utrNumber) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'UTR number is required to mark a payout as paid');
      }
      const now = new Date();
      const updated = await this.prisma.$transaction(async (db) => {
        const paid = await db.payoutRequest.update({
          where: { id: payoutId },
          data: {
            status: 'PAID',
            processedById: adminId,
            processedAt: now,
            remarks: input.remarks ?? payout.remarks,
          },
        });
        await db.paymentTransaction.create({
          data: {
            userId: payout.userId,
            payoutRequestId: payout.id,
            type: 'PAYMENT',
            method: 'RAZORPAY',
            status: 'CAPTURED',
            amount: payout.amount,
            utrNumber: input.utrNumber,
            idempotencyKey: `payout:paid:${payout.id}`,
            processedAt: now,
          },
        });
        return paid;
      });
      await sendNotification(this.prisma, {
        userId: payout.userId,
        type: 'PAYMENT',
        title: 'Payout completed',
        body: `â‚¹${toNumber(payout.amount).toFixed(2)} has been sent to your account (UTR: ${input.utrNumber}).`,
        data: { payoutRequestId: payout.id, utrNumber: input.utrNumber },
      });
      return this.serialize(updated);
    }

    // REJECT
    if (payout.status !== 'PENDING' && payout.status !== 'PROCESSING') {
      throw ApiException.conflict('INVALID_STATE', `Cannot reject a payout in ${payout.status} state`);
    }
    const reason = input.remarks?.trim();
    if (!reason) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'A reason is required to reject a payout');
    }
    const updated = await this.prisma.payoutRequest.update({
      where: { id: payoutId },
      data: {
        status: 'REJECTED',
        processedById: adminId,
        processedAt: new Date(),
        failureReason: reason,
        remarks: reason,
      },
    });
    await this.wallets.credit({
      userId: payout.userId,
      category: 'ADJUSTMENT',
      amount: toNumber(payout.amount),
      description: `Payout ${payout.requestNumber} rejected â€” amount returned to wallet`,
      payoutRequestId: payout.id,
      idempotencyKey: `payout:refund:${payout.id}`,
    });
    await sendNotification(this.prisma, {
      userId: payout.userId,
      type: 'PAYMENT',
      title: 'Payout rejected',
      body: `Your payout ${payout.requestNumber} was rejected (${reason}). The amount is back in your wallet.`,
      data: { payoutRequestId: payout.id },
    });
    return this.serialize(updated);
  }

  private serialize(payout: Prisma.PayoutRequestGetPayload<Record<string, never>>) {
    return {
      id: payout.id,
      requestNumber: payout.requestNumber,
      userId: payout.userId,
      role: payout.role,
      amount: toNumber(payout.amount),
      method: payout.method,
      status: payout.status,
      remarks: payout.remarks,
      failureReason: payout.failureReason,
      processedAt: payout.processedAt,
      createdAt: payout.createdAt,
    };
  }
}

