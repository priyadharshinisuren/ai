import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { CreateOfferDto, UpdateOfferDto, ValidateOfferDto } from './offers.dto';
import { OffersService } from './offers.service';

@Controller('offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  /** Public: offers live right now (live-room banner / product page). */
  @Get('live')
  live(
    @Query('showId') showId?: string,
    @Query('sellerId') sellerId?: string,
    @Query('productId') productId?: string,
  ) {
    return this.offers.listLive({ showId, sellerId, productId });
  }

  /** Seller's own offers (all, incl. inactive/expired). */
  @Get('mine')
  @UseGuards(JwtAuthGuard, SellerGuard)
  mine(@CurrentUser() user: AuthUser) {
    return this.offers.listMine(user);
  }

  /** Preview a coupon at checkout. 400 with reason when not applicable. */
  @Post('validate')
  @UseGuards(JwtAuthGuard)
  validate(@Body() dto: ValidateOfferDto) {
    return this.offers.validate(dto);
  }

  @Post()
  @UseGuards(JwtAuthGuard, SellerGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOfferDto) {
    return this.offers.create(user, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateOfferDto,
  ) {
    return this.offers.update(user, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.offers.remove(user, id);
  }
}
