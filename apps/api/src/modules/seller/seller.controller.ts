import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AVATAR_ID_INPUTS } from '../avatar/avatar.util';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { SellerService } from './seller.service';

export class SetSellerAvatarDto {
  // Catalog ids plus legacy 'mia' (normalized to 'aria' in the service).
  @IsIn(AVATAR_ID_INPUTS)
  avatarId!: string;
}

@Controller('seller')
export class SellerController {
  constructor(private readonly seller: SellerService) {}

  /** Creative seller dashboard aggregates. SELLER accounts only. */
  @Get('dashboard')
  @UseGuards(JwtAuthGuard, SellerGuard)
  dashboard(@CurrentUser() user: AuthUser) {
    return this.seller.dashboard(user);
  }

  /** Seller's default AI avatar presenter + catalog. Seller/admin. */
  @Get('avatar')
  @UseGuards(JwtAuthGuard, SellerGuard)
  getAvatar(@CurrentUser() user: AuthUser) {
    return this.seller.getAvatar(user);
  }

  /** Set the seller's default AI avatar presenter. Seller/admin. */
  @Patch('avatar')
  @UseGuards(JwtAuthGuard, SellerGuard)
  setAvatar(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetSellerAvatarDto,
  ) {
    return this.seller.setAvatar(user, dto.avatarId);
  }
}
