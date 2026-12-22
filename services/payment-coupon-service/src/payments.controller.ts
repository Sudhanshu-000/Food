import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  createPaymentOrderSchema,
  verifyPaymentSchema,
  walletLedgerQuerySchema,
  walletTopupOrderSchema,
  type CreatePaymentOrderInput,
  type VerifyPaymentInput,
  type WalletTopupOrderInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { PaymentService } from './payment.service';
import { WalletService } from './wallet.service';

const walletTopupVerifySchema = z.object({
  razorpayOrderId: z.string().min(5),
  razorpayPaymentId: z.string().min(5),
  razorpaySignature: z.string().min(10),
});

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentService,
    private readonly wallets: WalletService,
  ) {}

  @Get('options')
  options(@CurrentUser() user: GatewayUser) {
    return this.payments.getOptions(user.id);
  }

  @Post('create-order')
  createOrder(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(createPaymentOrderSchema)) input: CreatePaymentOrderInput,
  ) {
    return this.payments.createPaymentOrder(user.id, input.orderId);
  }

  @Post('verify')
  verify(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(verifyPaymentSchema)) input: VerifyPaymentInput,
  ) {
    return this.payments.verifyPayment(user.id, input);
  }

  /** Public endpoint — authenticated by Razorpay HMAC signature, not JWT. */
  @Post('webhook/razorpay')
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Body() body: unknown,
  ) {
    return this.payments.handleWebhook(req.rawBody, body, signature);
  }

  @Get('wallet')
  wallet(@CurrentUser() user: GatewayUser) {
    return this.wallets.getBalance(user.id);
  }

  @Get('wallet/ledger')
  ledger(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(walletLedgerQuerySchema)) query: z.infer<typeof walletLedgerQuerySchema>,
  ) {
    return this.wallets.ledger(user.id, query.page, query.limit);
  }

  @Post('wallet/topup-order')
  topupOrder(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(walletTopupOrderSchema)) input: WalletTopupOrderInput,
  ) {
    return this.payments.createWalletTopupOrder(user.id, input);
  }

  @Post('wallet/topup-verify')
  topupVerify(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(walletTopupVerifySchema)) input: z.infer<typeof walletTopupVerifySchema>,
  ) {
    return this.payments.verifyWalletTopup(user.id, input);
  }
}
