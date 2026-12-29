import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminModule } from './modules/admin/admin.module';
import { AuctionsModule } from './modules/auctions/auctions.module';
import { AuthModule } from './modules/auth/auth.module';
import { AvatarModule } from './modules/avatar/avatar.module';
import { AvatarVideosModule } from './modules/avatar-videos/avatar-videos.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ChatModule } from './modules/chat/chat.module';
import { HealthModule } from './modules/health/health.module';
import { LiveKitModule } from './modules/livekit/livekit.module';
import { OffersModule } from './modules/offers/offers.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProductsModule } from './modules/products/products.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SellerModule } from './modules/seller/seller.module';
import { ShowsModule } from './modules/shows/shows.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PrismaModule } from './prisma/prisma.module';

// Modular monolith: clear module boundaries now, split into services later
// only if scale demands it. See ARCHITECTURE.md.
@Module({
  imports: [
    // Drives the auction closing sweep (@Interval in AuctionClosingService).
    ScheduleModule.forRoot(),
    PrismaModule,
    RealtimeModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    ProductsModule,
    ShowsModule,
    LiveKitModule,
    AuctionsModule,
    OrdersModule,
    NotificationsModule,
    SellerModule,
    OffersModule,
    PaymentsModule,
    AvatarModule,
    AvatarVideosModule,
    ChatModule,
    AdminModule,
    UploadsModule,
  ],
})
export class AppModule {}
