import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OffersModule } from '../offers/offers.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [AuthModule, OffersModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
