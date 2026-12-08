-- Swiss stages (ticket #77): rounds are generated one at a time, and the
-- standings separate teams on the same points by their Buchholz score
-- first (the points of the opponents met)

-- AlterEnum
ALTER TYPE "standing_tiebreak" ADD VALUE 'buchholz' BEFORE 'head_to_head';

-- AlterEnum
ALTER TYPE "score_audit_action" ADD VALUE 'round_generated';

-- AlterTable
ALTER TABLE "stage_standing" ADD COLUMN     "buchholz" INTEGER;
