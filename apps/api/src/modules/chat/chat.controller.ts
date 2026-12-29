import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateThreadDto, SendMessageDto } from './chat.dto';
import { ChatService } from './chat.service';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  /** Get-or-create a DM thread with a seller (optionally about a product). */
  @Post('threads')
  createThread(@CurrentUser() user: AuthUser, @Body() dto: CreateThreadDto) {
    return this.chat.createThread(user, dto);
  }

  @Get('threads')
  listThreads(@CurrentUser() user: AuthUser) {
    return this.chat.listThreads(user);
  }

  /** Messages in a thread (participant only); marks it read for you. */
  @Get('threads/:id/messages')
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    return this.chat.listMessages(
      user,
      id,
      limit ? parseInt(limit, 10) || 50 : 50,
    );
  }

  @Post('threads/:id/messages')
  sendMessage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chat.sendMessage(user, id, dto.body);
  }
}
