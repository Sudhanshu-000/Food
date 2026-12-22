import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type {
  PaymentOptionsResponse,
  RazorpayCheckoutSession,
  RazorpayWebhookEvent,
  VerifyPaymentInput,
  WalletTopupOrderInput,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  loadCodPolicy,
  PrismaService,
  round2,
  sendNotification,
  toNumber,
} from '@ghar-ka-khana/service-kit';
import { RazorpayClient } from './razorpay.client';
import { WalletService } from './wallet.service';

const MIN_WALLET_TOPUP = 10;
const TERMINAL_ORDER_STATUSES = [
  'DELIVERED',
  'SELLER_REJECTED',
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_SELLER',
  'CANCELLED_BY_ADMIN',
  'REFUNDED',
  'FAILED',
];
const PAID_STATUSES = ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'];

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayClient,
    private readonly wallets: WalletService,
  ) {}

  async getOptions(userId: string): Promise<PaymentOptionsResponse> {
    const cod = await loadCodPolicy(this.prisma);
    const wallet = await this.wallets.getBalance(userId);
    return {
      codEnabled: cod.codEnabled,
      onlineEnabled: true,
      walletEnabled: !wallet.isFrozen,
      walletBalance: wallet.balance,
      minWalletTopup: MIN_WALLET_TOPUP,
    };
  }

  async createPaymentOrder(userId: string, orderId: string): Promise<RazorpayCheckoutSession> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: { select: { id: true, name: true, email: true, phone: true } } },
    });
    if (!order || order.customerId !== userId) {
      throw ApiException.notFound('NOT_FOUND', 'Order not found');
    }
    if (order.paymentMethod !== 'RAZORPAY') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This order is not set up for online payment');
    }
    if (PAID_STATUSES.includes(order.paymentStatus)) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This order has already been paid');
    }
    if (TERMINAL_ORDER_STATUSES.includes(order.status)) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This order can no longer be paid for');
    }

    const amount = round2(toNumber(order.totalAmount));
    const existingTx = await this.prisma.paymentTransaction.findFirst({
      where: {
        orderId,
        type: 'PAYMENT',
        method: 'RAZORPAY',
        status: { in: ['CREATED', 'PENDING'] },
        razorpayOrderId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });

    const keyId = this.razorpay.publicKeyId();
    let razorpayOrderId = existingTx?.razorpayOrderId ?? null;

    if (!razorpayOrderId) {
      const created = await this.razorpay.createOrder({
        amountInPaise: Math.round(amount * 100),
        receipt: order.orderNumber,
        notes: { orderId: order.id, userId, type: 'ORDER_PAYMENT' },
      });
      razorpayOrderId = created.id;
      await this.prisma.paymentTransaction.create({
        data: {
          userId,
          orderId,
          type: 'PAYMENT',
          method: 'RAZORPAY',
          status: 'PENDING',
          amount: new Prisma.Decimal(amount),
          razorpayOrderId,
          idempotencyKey: `rzp:pay:${orderId}:${razorpayOrderId}`,
        },
      });
    }

    return {
      orderId,
      amount,
      amountInPaise: Math.round(amount * 100),
      currency: 'INR',
      razorpayOrderId,
      razorpayKeyId: keyId,
      prefill: {
        name: order.customer.name ?? 'Customer',
        ...(order.customer.email ? { email: order.customer.email } : {}),
        contact: order.customer.phone ?? '',
      },
    };
  }

  async verifyPayment(userId: string, input: VerifyPaymentInput) {
    const tx = await this.prisma.paymentTransaction.findFirst({
      where: { userId, orderId: input.orderId, type: 'PAYMENT', razorpayOrderId: input.razorpayOrderId },
      orderBy: { createdAt: 'desc' },
    });
    if (!tx) throw ApiException.notFound('NOT_FOUND', 'Payment attempt not found for this order');

    if (tx.status === 'CAPTURED') {
      return { verified: true, alreadyVerified: true, orderId: input.orderId, paymentId: tx.razorpayPaymentId };
    }

    if (!this.razorpay.verifyPaymentSignature(input)) {
      await this.prisma.paymentTransaction.update({
        where: { id: tx.id },
        data: { status: 'FAILED', failureReason: 'Signature verification failed' },
      });
      throw ApiException.badRequest(
        'PAYMENT_FAILED',
        'Payment verification failed. If money was deducted it will be auto-refunded.',
      );
    }

    await this.capturePayment(tx.id, {
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });

    return { verified: true, alreadyVerified: false, orderId: input.orderId, paymentId: input.razorpayPaymentId };
  }

  private async capturePayment(
    transactionId: string,
    details: { razorpayPaymentId: string; razorpaySignature?: string | null },
  ): Promise<void> {
    const tx = await this.prisma.paymentTransaction.findUnique({ where: { id: transactionId } });
    if (!tx || tx.status === 'CAPTURED') return;
    const now = new Date();
    await this.prisma.$transaction(async (db) => {
      await db.paymentTransaction.update({
        where: { id: tx.id },
        data: {
          status: 'CAPTURED',
          razorpayPaymentId: details.razorpayPaymentId,
          razorpaySignature: details.razorpaySignature ?? null,
          processedAt: now,
        },
      });
      if (tx.orderId) {
        await db.order.update({ where: { id: tx.orderId }, data: { paymentStatus: 'CAPTURED' } });
      }
    });

    if (tx.type === 'WALLET_TOPUP') {
      await this.wallets.credit({
        userId: tx.userId,
        category: 'TOPUP',
        amount: toNumber(tx.amount),
        description: 'Wallet top-up via Razorpay',
        referenceType: 'PaymentTransaction',
        referenceId: tx.id,
        idempotencyKey: `topup:${tx.id}`,
      });
    }

    await sendNotification(this.prisma, {
      userId: tx.userId,
      type: 'PAYMENT',
      title: tx.type === 'WALLET_TOPUP' ? 'Wallet topped up' : 'Payment successful',
      body:
        tx.type === 'WALLET_TOPUP'
          ? `₹${toNumber(tx.amount).toFixed(2)} added to your Ghar Ka Khana wallet.`
          : `We received your payment of ₹${toNumber(tx.amount).toFixed(2)}.`,
      data: { orderId: tx.orderId, paymentId: details.razorpayPaymentId },
    });
  }

  async createWalletTopupOrder(userId: string, input: WalletTopupOrderInput) {
    const amount = round2(input.amount);
    if (amount < MIN_WALLET_TOPUP) {
      throw ApiException.badRequest('VALIDATION_ERROR', `Minimum wallet top-up is ₹${MIN_WALLET_TOPUP}`);
    }
    const keyId = this.razorpay.publicKeyId();
    const created = await this.razorpay.createOrder({
      amountInPaise: Math.round(amount * 100),
      receipt: `wt-${userId.slice(0, 8)}-${Date.now().toString(36)}`,
      notes: { userId, type: 'WALLET_TOPUP' },
    });
    const tx = await this.prisma.paymentTransaction.create({
      data: {
        userId,
        type: 'WALLET_TOPUP',
        method: 'RAZORPAY',
        status: 'PENDING',
        amount: new Prisma.Decimal(amount),
        razorpayOrderId: created.id,
        idempotencyKey: `rzp:topup:${created.id}`,
      },
    });
    return {
      transactionId: tx.id,
      amount,
      amountInPaise: Math.round(amount * 100),
      currency: 'INR',
      razorpayOrderId: created.id,
      razorpayKeyId: keyId,
      purpose: 'WALLET_TOPUP' as const,
    };
  }

  async verifyWalletTopup(
    userId: string,
    input: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string },
  ) {
    const tx = await this.prisma.paymentTransaction.findFirst({
      where: { userId, type: 'WALLET_TOPUP', razorpayOrderId: input.razorpayOrderId },
      orderBy: { createdAt: 'desc' },
    });
    if (!tx) throw ApiException.notFound('NOT_FOUND', 'Top-up attempt not found');
    if (tx.status === 'CAPTURED') {
      const wallet = await this.wallets.getBalance(userId);
      return { verified: true, alreadyVerified: true, balance: wallet.balance };
    }
    if (!this.razorpay.verifyPaymentSignature(input)) {
      await this.prisma.paymentTransaction.update({
        where: { id: tx.id },
        data: { status: 'FAILED', failureReason: 'Signature verification failed' },
      });
      throw ApiException.badRequest('PAYMENT_FAILED', 'Payment verification failed');
    }
    await this.capturePayment(tx.id, {
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });
    const wallet = await this.wallets.getBalance(userId);
    return { verified: true, alreadyVerified: false, balance: wallet.balance };
  }

  // ── Razorpay webhook ──────────────────────────────────────────────────────

  async handleWebhook(rawBody: Buffer | undefined, body: unknown, signature: string | undefined) {
    if (!rawBody) throw ApiException.badRequest('VALIDATION_ERROR', 'Missing raw webhook body');
    if (!this.razorpay.verifyWebhookSignature(rawBody, signature)) {
      throw ApiException.unauthorized('INVALID_SIGNATURE', 'Invalid Razorpay webhook signature');
    }
    const event = body as RazorpayWebhookEvent;
    const eventId = event?.event ?? 'unknown';

    switch (eventId) {
      case 'payment.captured':
      case 'order.paid': {
        const payment = event.payload?.payment?.entity;
        if (payment?.order_id && payment.id) {
          const rzpOrderId = String(payment.order_id);
          const rzpPaymentId = String(payment.id);
          const tx = await this.prisma.paymentTransaction.findFirst({
            where: { razorpayOrderId: rzpOrderId },
            orderBy: { createdAt: 'desc' },
          });
          if (tx) {
            await this.prisma.paymentTransaction.update({
              where: { id: tx.id },
              data: { webhookPayload: (event as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull },
            });
            await this.capturePayment(tx.id, { razorpayPaymentId: rzpPaymentId });
          }
        }
        break;
      }
      case 'payment.failed': {
        const payment = event.payload?.payment?.entity;
        if (payment?.order_id) {
          const tx = await this.prisma.paymentTransaction.findFirst({
            where: { razorpayOrderId: payment.order_id, status: { in: ['PENDING', 'CREATED'] } },
            orderBy: { createdAt: 'desc' },
          });
          if (tx) {
            await this.prisma.paymentTransaction.update({
              where: { id: tx.id },
              data: {
                status: 'FAILED',
                failureReason: payment.error_description ?? 'Payment failed at gateway',
                webhookPayload: (event as unknown as Prisma.InputJsonValue) ?? Prisma.JsonNull,
              },
            });
            if (tx.orderId) {
              await this.prisma.order.updateMany({
                where: { id: tx.orderId, paymentStatus: { in: ['PENDING', 'CREATED'] } },
                data: { paymentStatus: 'FAILED' },
              });
            }
          }
        }
        break;
      }
      case 'refund.processed': {
        const refund = event.payload?.refund?.entity;
        if (refund?.payment_id) {
          const rzpPaymentId = String(refund.payment_id);
          const tx = await this.prisma.paymentTransaction.findFirst({
            where: { razorpayPaymentId: rzpPaymentId, type: 'PAYMENT' },
            orderBy: { createdAt: 'desc' },
          });
          if (tx) {
            const refunded = round2(toNumber(tx.refundAmount ?? 0) + toNumber(refund.amount) / 100);
            const full = refunded >= toNumber(tx.amount);
            await this.prisma.paymentTransaction.update({
              where: { id: tx.id },
              data: {
                refundAmount: new Prisma.Decimal(refunded),
                razorpayRefundId: typeof refund.id === 'string' ? refund.id : tx.razorpayRefundId,
                status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
              },
            });
            if (tx.orderId) {
              await this.prisma.order.updateMany({
                where: { id: tx.orderId },
                data: { paymentStatus: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
              });
            }
          }
        }
        break;
      }
      case 'refund.failed': {
        this.logger.warn(`Razorpay refund.failed webhook received: ${JSON.stringify(event.payload?.refund?.entity ?? {})}`);
        break;
      }
      default:
        this.logger.log(`Unhandled Razorpay webhook event: ${eventId}`);
    }

    return { received: true, event: eventId };
  }
}
