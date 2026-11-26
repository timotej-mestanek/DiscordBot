ALTER TABLE "StreamerBotChatMetricEvent"
ADD COLUMN "mention_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "reply_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "command_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "link_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "question_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "caps_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "is_subscriber" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_vip" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_moderator" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "StreamerBotChatMetricMinute" (
    "id" TEXT NOT NULL,
    "batch_event_id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "minute" TIMESTAMP(3) NOT NULL,
    "messages" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StreamerBotChatMetricMinute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StreamerBotChatMetricMinute_batch_event_id_minute_key"
ON "StreamerBotChatMetricMinute"("batch_event_id", "minute");

CREATE INDEX "StreamerBotChatMetricMinute_platform_minute_idx"
ON "StreamerBotChatMetricMinute"("platform", "minute");
