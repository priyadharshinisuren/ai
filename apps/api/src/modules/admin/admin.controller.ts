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
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { AdminGuard } from '../auth/admin.guard';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminService } from './admin.service';

export class UpdateAdminUserDto {
  @IsOptional()
  @IsBoolean()
  suspended?: boolean;

  @IsOptional()
  @IsEnum(['BUYER', 'SELLER', 'ADMIN'])
  accountType?: 'BUYER' | 'SELLER' | 'ADMIN';
}

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview(@Query('days') days?: string) {
    return this.admin.overview(days ? parseInt(days, 10) || 30 : 30);
  }

  @Get('users')
  users(@Query('q') q?: string, @Query('type') type?: string) {
    return this.admin.listUsers({ q, type });
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
  ) {
    return this.admin.updateUser(user, id, dto);
  }

  @Get('products')
  products(@Query('q') q?: string, @Query('status') status?: string) {
    return this.admin.listProducts({ q, status });
  }

  @Delete('products/:id')
  removeProduct(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.admin.removeProduct(user, id);
  }

  @Get('shows')
  shows() {
    return this.admin.listShows();
  }

  @Post('shows/:id/end')
  endShow(@Param('id') id: string) {
    return this.admin.endShow(id);
  }

  @Post('auctions/:id/cancel')
  cancelAuction(@Param('id') id: string) {
    return this.admin.cancelAuction(id);
  }

  @Get('orders')
  orders(@Query('status') status?: string) {
    return this.admin.listOrders(status);
  }
}
