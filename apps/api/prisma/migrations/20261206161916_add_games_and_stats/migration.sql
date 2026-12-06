-- CreateEnum
CREATE TYPE "game_kind" AS ENUM ('esport', 'board_game', 'sport', 'other');

-- CreateEnum
CREATE TYPE "stat_type" AS ENUM ('number', 'choice', 'player');

-- CreateEnum
CREATE TYPE "stat_scope" AS ENUM ('round', 'team', 'player');

-- AlterTable
ALTER TABLE "game" ADD COLUMN     "description" TEXT,
ADD COLUMN     "kind" "game_kind" NOT NULL DEFAULT 'esport',
ADD COLUMN     "logo_url" TEXT;

-- CreateTable
CREATE TABLE "game_stat" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "stat_type" NOT NULL,
    "scope" "stat_scope" NOT NULL,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_stat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "round_stat" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "stat_id" UUID NOT NULL,
    "slot_position" INTEGER,
    "player_id" UUID,
    "number_value" INTEGER,
    "choice_value" TEXT,
    "player_value_id" UUID,

    CONSTRAINT "round_stat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "game_stat_game_id_name_key" ON "game_stat"("game_id", "name");

-- CreateIndex
CREATE INDEX "round_stat_round_id_idx" ON "round_stat"("round_id");

-- CreateIndex
CREATE INDEX "round_stat_stat_id_idx" ON "round_stat"("stat_id");

-- AddForeignKey
ALTER TABLE "game_stat" ADD CONSTRAINT "game_stat_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_stat" ADD CONSTRAINT "round_stat_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "round"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_stat" ADD CONSTRAINT "round_stat_stat_id_fkey" FOREIGN KEY ("stat_id") REFERENCES "game_stat"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_stat" ADD CONSTRAINT "round_stat_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "round_stat" ADD CONSTRAINT "round_stat_player_value_id_fkey" FOREIGN KEY ("player_value_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A statistic has a name, and only a choice has options to pick from
ALTER TABLE "game_stat"
  ADD CONSTRAINT "game_stat_name_not_blank" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "game_stat_options_match_type" CHECK (("type" = 'choice') = (coalesce(cardinality("options"), 0) > 0));

-- A value is about one team or one player at most, and holds exactly one
-- value: the column of its statistic's type, checked by the API
ALTER TABLE "round_stat"
  ADD CONSTRAINT "round_stat_one_subject" CHECK ("slot_position" IS NULL OR "player_id" IS NULL),
  ADD CONSTRAINT "round_stat_one_value" CHECK (num_nonnulls("number_value", "choice_value", "player_value_id") = 1);

-- Round statistics are raw, like the rounds: a correction is a new result
CREATE TRIGGER "round_stat_append_only" BEFORE UPDATE OR DELETE ON "round_stat"
  FOR EACH ROW EXECUTE FUNCTION reject_raw_mutation();
