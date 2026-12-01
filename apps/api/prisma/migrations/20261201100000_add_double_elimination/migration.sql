-- Double elimination (ticket #75): a match belongs to the winners bracket,
-- the losers bracket or the grand final. Existing matches are all single
-- elimination, so in the winners bracket.
CREATE TYPE "match_bracket" AS ENUM ('winners', 'losers', 'grand_final');

ALTER TABLE "match" ADD COLUMN "bracket" "match_bracket" NOT NULL DEFAULT 'winners';

-- Round 1 exists in each bracket: positions are unique per bracket
DROP INDEX "match_stage_id_bracket_round_position_key";
CREATE UNIQUE INDEX "match_stage_id_bracket_bracket_round_position_key" ON "match"("stage_id", "bracket", "bracket_round", "position");

-- A grand final reset that is not needed: the winners bracket side won
ALTER TYPE "match_state" ADD VALUE 'skipped';
