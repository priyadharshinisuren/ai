import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser, JwtPayload } from './auth.types';
import { jwtAccessSecret } from './jwt.config';

/**
 * Validates `Authorization: Bearer <access-token>` and attaches an
 * AuthUser to the request. The user is re-read from the DB so deleted
 * users and accountType changes take effect immediately, not at token expiry.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      // Bearer header normally; ?access_token= is accepted ONLY for the
      // hosted Razorpay checkout page, which the mobile app opens via
      // browser navigation (no way to send an Authorization header).
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: { path?: string; url?: string; query?: Record<string, unknown> }) => {
          const path = req.path ?? req.url ?? '';
          if (!path.includes('/payments/razorpay/checkout/')) return null;
          const token = req.query?.access_token;
          return typeof token === 'string' ? token : null;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: jwtAccessSecret(),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (payload.type !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true, email: true, name: true, isSeller: true, accountType: true,
        suspended: true,
        sellerProfile: { select: { shopName: true } },
      },
    });
    if (!user) throw new UnauthorizedException('Invalid token');
    if (user.suspended) throw new UnauthorizedException('Account suspended');
    const { sellerProfile, suspended: _suspended, ...rest } = user;
    return { ...rest, shopName: sellerProfile?.shopName ?? null };
  }
}
