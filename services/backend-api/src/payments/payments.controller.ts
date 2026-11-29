import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('checkout')
  initiateCheckout(@Body() body: { orderId: string }) {
    return this.paymentsService.initiateCheckout(body.orderId);
  }

  @Post('webhook')
  handleWebhook(
    @Body() body: { orderId: string; status: 'PAID' | 'FAILED'; providerRef: string },
    @Headers('x-webhook-signature') signature?: string,
  ) {
    return this.paymentsService.handleWebhook(body, signature);
  }
}
