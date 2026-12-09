CREATE TABLE "StreamerBotGameResult" (
    "game_id" TEXT NOT NULL,
    "twitch_user_id" TEXT NOT NULL,
    "twitch_user_login" TEXT NOT NULL,
    "winner_display_name" TEXT NOT NULL,
    "game" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "prize_type" TEXT NOT NULL,
    "prize_amount" INTEGER,
    "prize_crate_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StreamerBotGameResult_pkey" PRIMARY KEY ("game_id")
);

CREATE INDEX "StreamerBotGameResult_twitch_user_id_created_at_idx"
ON "StreamerBotGameResult"("twitch_user_id", "created_at");
