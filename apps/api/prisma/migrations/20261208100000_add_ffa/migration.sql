-- FFA stages (ticket #78): lobbies ranked by placement. The standings
-- separate participants on the same points by their best place, then
-- their number of 1st places

-- AlterEnum
ALTER TYPE "standing_tiebreak" ADD VALUE 'best_placement' BEFORE 'seed';
ALTER TYPE "standing_tiebreak" ADD VALUE 'wins' BEFORE 'seed';

-- AlterTable
ALTER TABLE "stage_standing" ADD COLUMN     "best_placement" INTEGER;
