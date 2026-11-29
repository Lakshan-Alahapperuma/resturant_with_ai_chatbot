import { Module } from '@nestjs/common';
import { KitchenController } from './kitchen.controller';
import { KitchenGateway } from './kitchen.gateway';

@Module({
  controllers: [KitchenController],
  providers: [KitchenGateway],
  exports: [KitchenGateway],
})
export class KitchenModule {}
