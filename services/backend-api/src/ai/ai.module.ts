import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [CartModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
