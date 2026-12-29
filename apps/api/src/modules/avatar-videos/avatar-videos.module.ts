import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AvatarProviderController,
  AvatarVideosController,
} from './avatar-videos.controller';
import { AvatarVideosService } from './avatar-videos.service';

@Module({
  imports: [AuthModule],
  controllers: [AvatarProviderController, AvatarVideosController],
  providers: [AvatarVideosService],
  exports: [AvatarVideosService],
})
export class AvatarVideosModule {}
