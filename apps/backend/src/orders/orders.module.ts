import { ShopController } from './shop.controller';
import { TrackingController } from './shipping';
import { DevicesController, PushWorker } from './notifications';
import { Module } from '@nestjs/common';
import { OrdersController, PaymentWebhookController } from './orders.controller';
import { OrdersService } from './orders.service';
import { RazorpayService } from './razorpay.service';

@Module({
  controllers: [ShopController, OrdersController, PaymentWebhookController, TrackingController, DevicesController],
  providers: [OrdersService, RazorpayService, PushWorker],
  exports: [OrdersService],
})
export class OrdersModule {}
