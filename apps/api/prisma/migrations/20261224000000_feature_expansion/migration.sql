-- Feature expansion: ADMIN accounts + suspension, product facets/ratings/
-- auction terms/avatar script, offers/coupons, Razorpay payment fields,
-- buyer<->seller DM threads, AI-avatar product Q&A log, and avatar
-- selection (seller default / per-product / per-question persona id).
-- Money stays integer paise everywhere.

-- AlterEnum
ALTER TYPE "AccountType" ADD VALUE 'ADMIN';

-- CreateEnum
CREATE TYPE "OfferKind" AS ENUM ('PERCENT', 'FLAT');

-- AlterTable: users
ALTER TABLE "users" ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: products
ALTER TABLE "products" ADD COLUMN "brand" TEXT NOT NULL DEFAULT '',
ADD COLUMN "type" TEXT NOT NULL DEFAULT '',
ADD COLUMN "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "rating_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "auction_start_price_paise" INTEGER,
ADD COLUMN "auction_increment_paise" INTEGER,
ADD COLUMN "avatar_id" TEXT NOT NULL DEFAULT 'aria',
ADD COLUMN "avatar_script" TEXT;

-- AlterTable: seller_profiles (default avatar for new products)
ALTER TABLE "seller_profiles" ADD COLUMN "avatar_id" TEXT NOT NULL DEFAULT 'aria';

-- AlterTable: orders
ALTER TABLE "orders" ADD COLUMN "discount_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "offer_id" TEXT,
ADD COLUMN "coupon_code" TEXT,
ADD COLUMN "checkout_key" TEXT;

-- AlterTable: payments
ALTER TABLE "payments" ADD COLUMN "provider_order_id" TEXT,
ADD COLUMN "provider_payment_id" TEXT,
ADD COLUMN "method" TEXT,
ADD COLUMN "idempotency_key" TEXT;

-- CreateTable: offers
CREATE TABLE "offers" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "kind" "OfferKind" NOT NULL,
    "value" INTEGER NOT NULL,
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "max_discount_paise" INTEGER,
    "product_id" TEXT,
    "show_id" TEXT,
    "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "usage_limit" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: message_threads
CREATE TABLE "message_threads" (
    "id" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "product_id" TEXT,
    "last_message_at" TIMESTAMP(3),
    "buyer_unread" INTEGER NOT NULL DEFAULT 0,
    "seller_unread" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "message_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable: direct_messages
CREATE TABLE "direct_messages" (
    "id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direct_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable: product_questions
CREATE TABLE "product_questions" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "user_id" TEXT,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'rule',
    "avatar_id" TEXT NOT NULL DEFAULT 'aria',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "products_brand_status_idx" ON "products"("brand", "status");
CREATE INDEX "products_type_status_idx" ON "products"("type", "status");
CREATE INDEX "products_seller_id_status_idx" ON "products"("seller_id", "status");
CREATE INDEX "orders_seller_id_created_at_idx" ON "orders"("seller_id", "created_at");
CREATE INDEX "orders_checkout_key_idx" ON "orders"("checkout_key");
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");
CREATE INDEX "payments_provider_order_id_idx" ON "payments"("provider_order_id");
CREATE INDEX "payments_order_id_status_idx" ON "payments"("order_id", "status");
CREATE UNIQUE INDEX "offers_seller_id_code_key" ON "offers"("seller_id", "code");
CREATE INDEX "offers_code_idx" ON "offers"("code");
CREATE INDEX "offers_seller_id_is_active_idx" ON "offers"("seller_id", "is_active");
CREATE UNIQUE INDEX "message_threads_buyer_id_seller_id_product_id_key" ON "message_threads"("buyer_id", "seller_id", "product_id");
CREATE INDEX "message_threads_buyer_id_last_message_at_idx" ON "message_threads"("buyer_id", "last_message_at");
CREATE INDEX "message_threads_seller_id_last_message_at_idx" ON "message_threads"("seller_id", "last_message_at");
CREATE INDEX "direct_messages_thread_id_created_at_idx" ON "direct_messages"("thread_id", "created_at");
CREATE INDEX "product_questions_product_id_created_at_idx" ON "product_questions"("product_id", "created_at");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "offers_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "offers_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "offers_show_id_fkey" FOREIGN KEY ("show_id") REFERENCES "live_shows"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "message_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "product_questions" ADD CONSTRAINT "product_questions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_questions" ADD CONSTRAINT "product_questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
