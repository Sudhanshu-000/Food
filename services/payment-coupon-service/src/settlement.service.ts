import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import {
  ApiException,
  PrismaService,
  round2,
  sendNotification,
  toNumber,
} from '@ghar-ka-khana/service-kit';
import { RazorpayClient } from './razorpay.client';
import { WalletService } from './wallet.service';

export interface RefundResult {
  refunded: boolean;
  method: 'COD' | 'WALLET' | 'RAZORPAY';
  amount: number;
  toWallet: boolean;
  message: string;
}

/**
 * Order money movements: delivery settlements (seller/rider/admin commission)
 * and cancellation / rejection refunds. All entries use idempotency keys so
 * retries never double-credit.
 */
@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallets: WalletService,
    private readonly razorpay: RazorpayClient,
  ) {}

  /** Settles earnings for a DELIVERED order. Safe to call multiple times. */
  async settleOrder(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        seller: { select: { userId: true } },
        deliveryPartner: { select: { userId: true } },
      },
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (order.status !== 'DELIVERED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Only delivered orders can be settled');
    }

    if (order.paymentMethod === 'COD' && order.paymentStatus !== 'CAPTURED') {
      await this.prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'CAPTURED' } });
    }
    const paymentStatus = order.paymentMethod === 'COD' ? 'CAPTURED' : order.paymentStatus;
    if (paymentStatus !== 'CAPTURED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Order payment is not captured yet');
    }

    const sellerEarning = round2(toNumber(order.sellerEarning));
    const riderEarning = round2(toNumber(order.riderEarning));
    const commissionAmount = round2(toNumber(order.commissionAmount));
    const results: string[] = [];

    if (sellerEarning > 0) {
      await this.wallets.credit({
        userId: order.seller.userId,
        category: 'SELLER_EARNING',
        amount: sellerEarning,
        description: `Earning for order ${order.orderNumber}`,
        orderId: order.id,
        idempotencyKey: `settle:seller:${order.id}`,
      });
      results.push('seller');
    }

    if (riderEarning > 0 && order.deliveryPartner) {
      await this.wallets.credit({
        userId: order.deliveryPartner.userId,
        category: 'RIDER_EARNING',
        amount: riderEarning,
        description: `Delivery earning for order ${order.orderNumber}`,
        orderId: order.id,
        idempotencyKey: `settle:rider:${order.id}`,
      });
      results.push('rider');
    }

    if (commissionAmount > 0) {
      const admin = await this.prisma.user.findFirst({
        where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, status: 'ACTIVE' },
        orderBy: { role: 'desc' },
        select: { id: true },
      });
      if (admin) {
        await this.wallets.credit({
          userId: admin.id,
          category: 'COMMISSION',
          amount: commissionAmount,
          description: `Platform commission for order ${order.orderNumber}`,
          orderId: order.id,
          idempotencyKey: `settle:commission:${order.id}`,
        });
        results.push('commission');
      } else {
        this.logger.warn(`No active admin user found for commission of order ${order.id}`);
      }
    }

    await sendNotification(this.prisma, {
      userId: order.seller.userId,
      type: 'PAYMENT',
      title: 'Earnings added to wallet',
      body: `₹${sellerEarning.toFixed(2)} for order ${order.orderNumber} has been added to your wallet.`,
      data: { orderId: order.id },
    });

    return { orderId: order.id, settled: results, sellerEarning, riderEarning, commissionAmount };
  }

  /**
   * Refunds a cancelled/rejected order. Wallet payments (and COD with no
   * captured money) are handled instantly; Razorpay payments try the gateway
   * refund first and fall back to wallet credit so the customer never loses money.
   */
  async refundOrder(input: {
    orderId: string;
    amount?: number;
    reason?: string;
    toWallet?: boolean;
  }): Promise<RefundResult> {
    const order = await this.prisma.order.findUnique({
      where: { id: input.orderId },
      include: {
        paymentTransactions: { where: { type: 'PAYMENT' }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');

    const existingRefund = await this.prisma.paymentTransaction.findUnique({
      where: { idempotencyKey: `refund:order:${order.id}` },
    });
    if (existingRefund) {
      return {
        refunded: true,
        method: order.paymentMethod === 'COD' ? 'COD' : order.paymentMethod,
        amount: toNumber(existingRefund.amount),
        toWallet: existingRefund.method === 'WALLET',
        message: 'Refund already processed',
      };
    }

    if (order.paymentMethod === 'COD') {
      return { refunded: false, method: 'COD', amount: 0, toWallet: false, message: 'No prepaid amount to refund for COD orders' };
    }

    const paidTx = order.paymentTransactions.find((tx) => tx.status === 'CAPTURED' || tx.status === 'PARTIALLY_REFUNDED');
    const paidAmount = paidTx ? toNumber(paidTx.amount) : order.paymentStatus === 'CAPTURED' ? toNumber(order.totalAmount) : 0;
    if (!paidTx && paidAmount === 0) {
      return {
        refunded: false,
        method: order.paymentMethod,
        amount: 0,
        toWallet: false,
        message: 'No captured payment found for this order',
      };
    }

    const alreadyRefunded = paidTx ? toNumber(paidTx.refundAmount ?? 0) : 0;
    const refundable = round2(Math.max(0, paidAmount - alreadyRefunded));
    if (refundable <= 0) {
      return { refunded: true, method: order.paymentMethod, amount: 0, toWallet: false, message: 'Order is already fully refunded' };
    }
    const refundAmount = round2(Math.min(input.amount ?? refundable, refundable));
    if (refundAmount <= 0) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Refund amount must be greater than zero');
    }
    const fullRefund = round2(alreadyRefunded + refundAmount) >= paidAmount;
    const note = input.reason ?? `Refund for order ${order.orderNumber}`;

    if (order.paymentMethod === 'WALLET' || input.toWallet) {
      await this.wallets.credit({
        userId: order.customerId,
        category: 'ORDER_REFUND',
        amount: refundAmount,
        description: note,
        orderId: order.id,
        idempotencyKey: `refund:order:${order.id}`,
      });
      await this.recordRefund(order.id, order.customerId, 'WALLET', refundAmount, paidTx?.id ?? null, fullRefund, order.paymentMethod === 'WALLET' ? `refund:order:${order.id}` : `refund:tx:${order.id}`);
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: fullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
      });
      await this.notifyRefund(order.customerId, order.id, order.orderNumber, refundAmount, 'wallet');
      return { refunded: true, method: 'WALLET', amount: refundAmount, toWallet: true, message: 'Refund credited to wallet' };
    }

    // Razorpay refund with wallet fallback if the gateway call fails.
    if (paidTx?.razorpayPaymentId) {
      try {
        const refund = await this.razorpay.refundPayment(paidTx.razorpayPaymentId, Math.round(refundAmount * 100), {
          orderId: order.id,
          reason: note,
        });
        await this.prisma.$transaction(async (db) => {
          const totalRefunded = round2(alreadyRefunded + refundAmount);
          const isFull = totalRefunded >= paidAmount;
          await db.paymentTransaction.update({
            where: { id: paidTx.id },
            data: {
              refundAmount: new Prisma.Decimal(totalRefunded),
              razorpayRefundId: refund.id,
              status: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
            },
          });
          await db.paymentTransaction.create({
            data: {
              userId: order.customerId,
              orderId: order.id,
              type: 'REFUND',
              method: 'RAZORPAY',
              status: 'REFUNDED',
              amount: new Prisma.Decimal(refundAmount),
              refundAmount: new Prisma.Decimal(refundAmount),
              razorpayPaymentId: paidTx.razorpayPaymentId,
              razorpayRefundId: refund.id,
              idempotencyKey: `refund:tx:${order.id}:${refund.id}`,
              processedAt: new Date(),
            },
          });
          await db.order.update({
            where: { id: order.id },
            data: { paymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
          });
        });
        await this.notifyRefund(order.customerId, order.id, order.orderNumber, refundAmount, 'original payment method');
        return { refunded: true, method: 'RAZORPAY', amount: refundAmount, toWallet: false, message: 'Refund initiated to original payment method' };
      } catch (error) {
        this.logger.error(`Razorpay refund failed for order ${order.id}, falling back to wallet credit: ${(error as Error).message}`);
      }
    }

    await this.wallets.credit({
      userId: order.customerId,
      category: 'ORDER_REFUND',
      amount: refundAmount,
      description: `${note} (credited to wallet)`,
      orderId: order.id,
      idempotencyKey: `refund:order:${order.id}`,
    });
    await this.prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: fullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
    });
    await this.notifyRefund(order.customerId, order.id, order.orderNumber, refundAmount, 'wallet');
    return { refunded: true, method: 'WALLET', amount: refundAmount, toWallet: true, message: 'Refund credited to wallet' };
  }

  private async recordRefund(
    orderId: string,
    userId: string,
    method: 'WALLET' | 'RAZORPAY',
    amount: number,
    _originalTxId: string | null,
    fullRefund: boolean,
    idempotencyKey: string,
  ): Promise<void> {
    const exists = await this.prisma.paymentTransaction.findUnique({ where: { idempotencyKey } });
    if (exists) return;
    await this.prisma.paymentTransaction.create({
      data: {
        userId,
        orderId,
        type: 'REFUND',
        method,
        status: fullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        amount: new Prisma.Decimal(amount),
        refundAmount: new Prisma.Decimal(amount),
        idempotencyKey,
        processedAt: new Date(),
      },
    });
  }

  private async notifyRefund(
    userId: string,
    orderId: string,
    orderNumber: string,
    amount: number,
    destination: string,
  ): Promise<void> {
    await sendNotification(this.prisma, {
      userId,
      type: 'PAYMENT',
      title: 'Refund processed',
      body: `₹${amount.toFixed(2)} for order ${orderNumber} has been refunded to your ${destination}.`,
      data: { orderId },
    });
  }
}
