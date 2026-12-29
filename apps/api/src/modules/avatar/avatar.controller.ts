import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AvatarService } from './avatar.service';
import { AVATAR_ID_INPUTS } from './avatar.util';

export class AskQuestionDto {
  @IsString()
  @Length(1, 500)
  question!: string;

  /** Shopper's chosen presenter; omitted = the product's own avatar. */
  @IsOptional()
  @IsIn(AVATAR_ID_INPUTS)
  avatarId?: string;
}

/** Public avatar catalog for picker UIs. */
@Controller('avatars')
export class AvatarsController {
  constructor(private readonly avatar: AvatarService) {}

  @Get()
  list() {
    return this.avatar.listAvatars();
  }
}

@Controller('products')
export class AvatarController {
  constructor(
    private readonly avatar: AvatarService,
    private readonly auth: AuthService,
  ) {}

  /**
   * AI avatar presenter card. Public. Defaults to the product's avatar;
   * ?avatarId= previews another persona (fresh script, not persisted;
   * invalid id -> 400). ?refresh=1 regenerates the cached script only
   * when the caller is the owner/admin (JWT optional here — an
   * unauthenticated refresh is ignored, not an error).
   */
  @Get(':id/avatar')
  async getAvatar(
    @Param('id') id: string,
    @Query('refresh') refresh?: string,
    @Query('avatarId') avatarId?: string,
    @Req() req?: { headers?: Record<string, string | undefined> },
  ) {
    const header = req?.headers?.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length)
      : undefined;
    const user = token ? await this.auth.verifyAccessToken(token) : null;
    return this.avatar.getAvatar(
      id,
      refresh === '1' || refresh === 'true',
      user,
      avatarId,
    );
  }

  /** Ask the chosen avatar about this product (grounded). Sign-in required. */
  @Post(':id/ask')
  @UseGuards(JwtAuthGuard)
  ask(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AskQuestionDto,
  ) {
    return this.avatar.ask(user, id, dto.question.trim(), dto.avatarId);
  }

  @Get(':id/questions')
  questions(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.avatar.listQuestions(
      id,
      limit ? parseInt(limit, 10) || 20 : 20,
    );
  }
}
