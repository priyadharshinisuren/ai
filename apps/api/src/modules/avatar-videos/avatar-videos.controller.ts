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
import {
  CreateAvatarVideoDto,
  NuanceSessionDto,
  ScriptTemplateDto,
  UpdateAvatarVideoDto,
} from './avatar-videos.dto';
import { AvatarVideosService } from './avatar-videos.service';

/** Avatar provider status (public, booleans only — never key values). */
@Controller('avatar')
export class AvatarProviderController {
  constructor(private readonly videos: AvatarVideosService) {}

  @Get('provider-status')
  providerStatus() {
    return this.videos.providerStatus();
  }

  /**
   * Mint a Nuance Labs session token (signed-in users only — anyone
   * holding a token can start a paid conversation on our account).
   * Returns configured:false + portrait fallback when unconfigured.
   */
  @Post('nuance/session-token')
  @UseGuards(JwtAuthGuard)
  mintNuanceSession(
    @CurrentUser() user: AuthUser,
    @Body() dto: NuanceSessionDto,
  ) {
    return this.videos.mintNuanceSession(user, dto ?? {});
  }
}

/** Pre-recorded 10-minute avatar explaining videos. */
@Controller('avatar-videos')
export class AvatarVideosController {
  constructor(private readonly videos: AvatarVideosService) {}

  @Get()
  list(@Query('sellerId') sellerId?: string) {
    return this.videos.list(sellerId);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, SellerGuard)
  mine(@CurrentUser() user: AuthUser) {
    return this.videos.listMine(user);
  }

  /** 10-minute script + chapters + Nuance system prompt for products. */
  @Post('script-template')
  @UseGuards(JwtAuthGuard, SellerGuard)
  scriptTemplate(@Body() dto: ScriptTemplateDto) {
    return this.videos.scriptTemplate(dto.productIds, dto.offerCode);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.videos.get(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, SellerGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAvatarVideoDto) {
    return this.videos.create(user, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAvatarVideoDto,
  ) {
    return this.videos.update(user, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, SellerGuard)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videos.remove(user, id);
  }
}
