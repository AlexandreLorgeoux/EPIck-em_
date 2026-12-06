-- Stage chaining (ticket #79): a final bracket slot is filled by a rank in
-- a group of the stage before ("first of group A")

-- AlterEnum
ALTER TYPE "slot_resolved_from" ADD VALUE 'stage_rank' BEFORE 'bye';

-- AlterTable
ALTER TABLE "match_slot" ADD COLUMN     "feeder_pool_id" UUID;

-- AddForeignKey
ALTER TABLE "match_slot" ADD CONSTRAINT "match_slot_feeder_pool_id_fkey" FOREIGN KEY ("feeder_pool_id") REFERENCES "pool"("id") ON DELETE SET NULL ON UPDATE CASCADE;
