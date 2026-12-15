-- Tournament registration (ticket #107): a refused status, the audit actions
-- for the admin's answers, the order of the waiting list, and the invitations
-- of an invite-only tournament.

-- AlterEnum
ALTER TYPE "registration_status" ADD VALUE 'refused';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "score_audit_action" ADD VALUE 'registration_accepted';
ALTER TYPE "score_audit_action" ADD VALUE 'registration_refused';

-- AlterTable
ALTER TABLE "registration" ADD COLUMN     "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "tournament_invite" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "team_id" UUID,
    "player_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "tournament_invite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tournament_invite_token_key" ON "tournament_invite"("token");

-- CreateIndex
CREATE INDEX "tournament_invite_tournament_id_idx" ON "tournament_invite"("tournament_id");

-- AddForeignKey
ALTER TABLE "tournament_invite" ADD CONSTRAINT "tournament_invite_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_invite" ADD CONSTRAINT "tournament_invite_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournament_invite" ADD CONSTRAINT "tournament_invite_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- An invitation is for one team, or one player, or for nobody in particular
-- (a link): never for both
ALTER TABLE "tournament_invite" ADD CONSTRAINT "tournament_invite_one_target"
  CHECK (NOT ("team_id" IS NOT NULL AND "player_id" IS NOT NULL));
