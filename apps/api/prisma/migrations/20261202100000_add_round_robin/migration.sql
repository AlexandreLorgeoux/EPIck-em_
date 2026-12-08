-- Round robin stages (ticket #76): groups (pool), who plays in each group
-- (pool_member, frozen once the stage starts) and the standings, derived
-- by the recalculation like the bracket (layer 2, data model section 6)

-- CreateEnum
CREATE TYPE "standing_tiebreak" AS ENUM ('head_to_head', 'round_difference', 'rounds_won', 'seed');

-- AlterTable
ALTER TABLE "match" ADD COLUMN     "pool_id" UUID;

-- CreateTable
CREATE TABLE "pool" (
    "id" UUID NOT NULL,
    "stage_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "pool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pool_member" (
    "pool_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "assigned_by" "seeding_mode" NOT NULL,

    CONSTRAINT "pool_member_pkey" PRIMARY KEY ("pool_id","registration_id")
);

-- CreateTable
CREATE TABLE "stage_standing" (
    "stage_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "pool_id" UUID,
    "rank" INTEGER NOT NULL,
    "played" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "draws" INTEGER NOT NULL,
    "losses" INTEGER NOT NULL,
    "rounds_won" INTEGER NOT NULL,
    "rounds_lost" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "tiebreak" "standing_tiebreak",

    CONSTRAINT "stage_standing_pkey" PRIMARY KEY ("stage_id","registration_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pool_stage_id_position_key" ON "pool"("stage_id", "position");

-- CreateIndex
CREATE INDEX "pool_member_registration_id_idx" ON "pool_member"("registration_id");

-- CreateIndex
CREATE UNIQUE INDEX "pool_member_pool_id_position_key" ON "pool_member"("pool_id", "position");

-- CreateIndex
CREATE INDEX "stage_standing_pool_id_idx" ON "stage_standing"("pool_id");

-- AddForeignKey
ALTER TABLE "pool" ADD CONSTRAINT "pool_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_member" ADD CONSTRAINT "pool_member_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pool"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pool_member" ADD CONSTRAINT "pool_member_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_standing" ADD CONSTRAINT "stage_standing_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_standing" ADD CONSTRAINT "stage_standing_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pool"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_standing" ADD CONSTRAINT "stage_standing_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match" ADD CONSTRAINT "match_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pool"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Counters are never negative
ALTER TABLE "stage_standing" ADD CONSTRAINT "stage_standing_counts" CHECK (
  "rank" >= 1 AND "played" >= 0 AND "wins" >= 0 AND "draws" >= 0
  AND "losses" >= 0 AND "rounds_won" >= 0 AND "rounds_lost" >= 0
);

-- Derived: only the recalculation writes it, like slot_assignment
CREATE TRIGGER "stage_standing_derived_only" BEFORE INSERT OR UPDATE OR DELETE ON "stage_standing"
  FOR EACH ROW EXECUTE FUNCTION guard_derived_write();
