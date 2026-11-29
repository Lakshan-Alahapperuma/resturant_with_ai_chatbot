import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { KitchenModule } from '../kitchen/kitchen.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [CartModule, KitchenModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
