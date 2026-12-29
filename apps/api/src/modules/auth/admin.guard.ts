import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthUser } from './auth.types';

/**
 * Admin-only endpoints (/admin/*). Use after JwtAuthGuard:
 * @UseGuards(JwtAuthGuard, AdminGuard). ADMIN accounts are created by
 * seed/admin action only — register/OTP reject accountType ADMIN.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user || user.accountType !== 'ADMIN') {
      throw new ForbiddenException('Admin account required.');
    }
    return true;
  }
}
