import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OffersModule } from '../offers/offers.module';
import { AvatarController, AvatarsController } from './avatar.controller';
import { AvatarService } from './avatar.service';

@Module({
  imports: [AuthModule, OffersModule],
  controllers: [AvatarController, AvatarsController],
  providers: [AvatarService],
  exports: [AvatarService],
})
export class AvatarModule {}
