import { Injectable } from '@nestjs/common';
import { Prisma, type LedgerCategory, type LedgerType } from '@ghar-ka-khana/database';
import {
  ApiException,
  buildPaginated,
  PrismaService,
  round2,
  toNumber,
  type Paginated,
} from '@ghar-ka-khana/service-kit';

export interface MutateWalletInput {
  userId: string;
  type: LedgerType;
  category: LedgerCategory;
  amount: number;
  description: string;
  orderId?: string;
  payoutRequestId?: string;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
}

export interface WalletMutationResult {
  walletId: string;
  balance: number;
  ledgerId: string;
  duplicate: boolean;
}

/**
 * Append-only wallet ledger with `SELECT ... FOR UPDATE` row locking and
 * idempotency keys so retries never double-credit or double-debit.
 */
@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async mutate(input: MutateWalletInput): Promise<WalletMutationResult> {
    const amount = round2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Wallet amount must be greater than zero');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const wallet = await tx.wallet.upsert({
          where: { userId: input.userId },
          create: { userId: input.userId },
          update: {},
          select: { id: true },
        });

        const locked = await tx.$queryRaw<Array<{ id: string; balance: Prisma.Decimal; isFrozen: boolean }>>`
          SELECT id, balance, "isFrozen" FROM wallets WHERE id = ${wallet.id}::uuid FOR UPDATE;
        `;
        const row = locked[0];
        if (!row) throw ApiException.internal('Wallet could not be locked');

        if (input.idempotencyKey) {
          const existing = await tx.walletLedger.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
          if (existing) {
            return {
              walletId: row.id,
              balance: toNumber(existing.balanceAfter),
              ledgerId: existing.id,
              duplicate: true,
            };
          }
        }

        if (row.isFrozen && input.type === 'DEBIT') {
          throw ApiException.badRequest('WALLET_FROZEN', 'Your wallet is frozen. Please contact support.');
        }

        const current = toNumber(row.balance);
        const next = round2(input.type === 'CREDIT' ? current + amount : current - amount);
        if (input.type === 'DEBIT' && next < 0) {
          throw ApiException.badRequest(
            'INSUFFICIENT_BALANCE',
            'Insufficient wallet balance for this payment',
            { balance: current, required: amount },
          );
        }

        await tx.wallet.update({
          where: { id: row.id },
          data: { balance: new Prisma.Decimal(next) },
        });

        const ledger = await tx.walletLedger.create({
          data: {
            walletId: row.id,
            userId: input.userId,
            type: input.type,
            category: input.category,
            amount: new Prisma.Decimal(amount),
            balanceAfter: new Prisma.Decimal(next),
            description: input.description,
            ...(input.orderId ? { orderId: input.orderId } : {}),
            ...(input.payoutRequestId ? { payoutRequestId: input.payoutRequestId } : {}),
            ...(input.referenceType ? { referenceType: input.referenceType } : {}),
            ...(input.referenceId ? { referenceId: input.referenceId } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          },
          select: { id: true },
        });

        return { walletId: row.id, balance: next, ledgerId: ledger.id, duplicate: false };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && input.idempotencyKey) {
        const existing = await this.prisma.walletLedger.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (existing) {
          return {
            walletId: existing.walletId,
            balance: toNumber(existing.balanceAfter),
            ledgerId: existing.id,
            duplicate: true,
          };
        }
      }
      throw error;
    }
  }

  credit(input: Omit<MutateWalletInput, 'type'>): Promise<WalletMutationResult> {
    return this.mutate({ ...input, type: 'CREDIT' });
  }

  debit(input: Omit<MutateWalletInput, 'type'>): Promise<WalletMutationResult> {
    return this.mutate({ ...input, type: 'DEBIT' });
  }

  async getBalance(userId: string): Promise<{ balance: number; currency: string; isFrozen: boolean }> {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    return {
      balance: wallet ? toNumber(wallet.balance) : 0,
      currency: wallet?.currency ?? 'INR',
      isFrozen: wallet?.isFrozen ?? false,
    };
  }

  async ledger(userId: string, page: number, limit: number): Promise<Paginated<unknown>> {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.walletLedger.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.walletLedger.count({ where }),
    ]);
    const mapped = items.map((entry) => ({
      id: entry.id,
      type: entry.type,
      category: entry.category,
      amount: toNumber(entry.amount),
      balanceAfter: toNumber(entry.balanceAfter),
      description: entry.description,
      orderId: entry.orderId,
      payoutRequestId: entry.payoutRequestId,
      createdAt: entry.createdAt,
    }));
    return buildPaginated(mapped, total, page, limit);
  }
}
