-- Pre-recorded 15-minute avatar explaining video support on videos.
ALTER TABLE "videos" ADD COLUMN "title" TEXT NOT NULL DEFAULT '';
ALTER TABLE "videos" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'FEED';
ALTER TABLE "videos" ADD COLUMN "duration_seconds" INTEGER NOT NULL DEFAULT 900;
ALTER TABLE "videos" ADD COLUMN "avatar_id" TEXT NOT NULL DEFAULT 'aria';
ALTER TABLE "videos" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'upload';
ALTER TABLE "videos" ADD COLUMN "chapters" JSONB;
ALTER TABLE "videos" ADD COLUMN "script" JSONB;
ALTER TABLE "videos" ADD COLUMN "product_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "videos" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'PUBLISHED';
CREATE INDEX "videos_kind_status_idx" ON "videos"("kind", "status");
