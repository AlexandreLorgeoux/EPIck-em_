-- Team roster management (ticket #106): invitation links a captain shares,
-- and the requests of players asking to join a team.

-- CreateEnum
CREATE TYPE "join_request_status" AS ENUM ('pending', 'accepted', 'refused', 'cancelled');

-- CreateTable
CREATE TABLE "team_invite" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "created_by_player_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "team_invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_join_request" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "player_id" UUID NOT NULL,
    "status" "join_request_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "team_join_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_invite_token_key" ON "team_invite"("token");

-- CreateIndex
CREATE INDEX "team_invite_team_id_idx" ON "team_invite"("team_id");

-- CreateIndex
CREATE INDEX "team_join_request_team_id_status_idx" ON "team_join_request"("team_id", "status");

-- CreateIndex
CREATE INDEX "team_join_request_player_id_idx" ON "team_join_request"("player_id");

-- AddForeignKey
ALTER TABLE "team_invite" ADD CONSTRAINT "team_invite_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_invite" ADD CONSTRAINT "team_invite_created_by_player_id_fkey" FOREIGN KEY ("created_by_player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_join_request" ADD CONSTRAINT "team_join_request_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_join_request" ADD CONSTRAINT "team_join_request_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

