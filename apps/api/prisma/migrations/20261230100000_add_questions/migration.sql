-- CreateEnum
CREATE TYPE "question_kind" AS ENUM ('most_chosen', 'ranking', 'number_total');

-- CreateTable
CREATE TABLE "question_template" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "question_kind" NOT NULL,
    "picks" INTEGER NOT NULL DEFAULT 1,
    "requires" JSONB NOT NULL DEFAULT '{}',
    "position" INTEGER NOT NULL,

    CONSTRAINT "question_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question" (
    "id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "prompt" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "locks_at" TIMESTAMPTZ(6),
    "registration_id" UUID,
    "stat_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "voided_reason" TEXT,
    "voided_by" UUID,

    CONSTRAINT "question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_option" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "registration_id" UUID,
    "condition" JSONB,

    CONSTRAINT "question_option_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer_choice" (
    "answer_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,

    CONSTRAINT "answer_choice_pkey" PRIMARY KEY ("answer_id","option_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "question_template_code_key" ON "question_template"("code");

-- CreateIndex
CREATE UNIQUE INDEX "question_template_position_key" ON "question_template"("position");

-- CreateIndex
CREATE INDEX "question_tournament_id_idx" ON "question"("tournament_id");

-- CreateIndex
CREATE UNIQUE INDEX "question_option_question_id_position_key" ON "question_option"("question_id", "position");

-- CreateIndex
CREATE INDEX "answer_user_id_idx" ON "answer"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "answer_question_id_user_id_version_key" ON "answer"("question_id", "user_id", "version");

-- CreateIndex
CREATE INDEX "answer_choice_option_id_idx" ON "answer_choice"("option_id");

-- AddForeignKey
ALTER TABLE "question" ADD CONSTRAINT "question_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question" ADD CONSTRAINT "question_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "question_template"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question" ADD CONSTRAINT "question_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question" ADD CONSTRAINT "question_stat_id_fkey" FOREIGN KEY ("stat_id") REFERENCES "game_stat"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question" ADD CONSTRAINT "question_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_option" ADD CONSTRAINT "question_option_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_option" ADD CONSTRAINT "question_option_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer" ADD CONSTRAINT "answer_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer" ADD CONSTRAINT "answer_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_choice" ADD CONSTRAINT "answer_choice_answer_id_fkey" FOREIGN KEY ("answer_id") REFERENCES "answer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_choice" ADD CONSTRAINT "answer_choice_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "question_option"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Written by hand: reference rows, checks and triggers Prisma cannot express

-- The question templates (docs/database-schema.md, "Pick'em questions")
INSERT INTO "question_template" ("id", "code", "name", "kind", "picks", "requires", "position") VALUES
  (gen_random_uuid(), 'tournament_winner', 'Vainqueur du tournoi', 'ranking', 1, '{"singleRanking": true}', 1),
  (gen_random_uuid(), 'finalists', 'Finalistes', 'ranking', 2, '{"finalMatch": true}', 2),
  (gen_random_uuid(), 'final_place', 'Place finale d''un participant', 'ranking', 1, '{"singleRanking": true}', 3),
  (gen_random_uuid(), 'last_round_matches', 'Matchs décidés à la dernière manche', 'number_total', 1, '{"bestOf": 3}', 4),
  (gen_random_uuid(), 'most_chosen_stat', 'Choix le plus fréquent d''une statistique', 'most_chosen', 1, '{"choiceStat": true}', 5);

ALTER TABLE "question_template"
  ADD CONSTRAINT "question_template_picks_positive" CHECK ("picks" >= 1);

ALTER TABLE "question"
  -- Points only, never a stake: a question is worth something, and answering costs nothing
  ADD CONSTRAINT "question_points_range" CHECK ("points" BETWEEN 1 AND 100),
  -- A cancelled question always says why
  ADD CONSTRAINT "question_voided_consistent"
    CHECK (("voided_at" IS NULL) = ("voided_reason" IS NULL));

ALTER TABLE "answer"
  ADD CONSTRAINT "answer_version_positive" CHECK ("version" >= 1);

-- Once someone answered, a question only changes to be cancelled (or
-- restored): what they answered to must stay what is resolved
CREATE FUNCTION guard_answered_question() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."tournament_id", NEW."template_id", NEW."prompt", NEW."points", NEW."locks_at", NEW."registration_id", NEW."stat_id")
      IS DISTINCT FROM
     (OLD."tournament_id", OLD."template_id", OLD."prompt", OLD."points", OLD."locks_at", OLD."registration_id", OLD."stat_id")
     AND EXISTS (SELECT 1 FROM "answer" WHERE "question_id" = OLD."id") THEN
    RAISE EXCEPTION 'question % has answers: it can only be cancelled', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "question_frozen_once_answered" BEFORE UPDATE ON "question"
  FOR EACH ROW EXECUTE FUNCTION guard_answered_question();

-- Answers are append-only: a change is a new version
CREATE TRIGGER "answer_append_only" BEFORE UPDATE OR DELETE ON "answer"
  FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();

CREATE TRIGGER "answer_choice_append_only" BEFORE UPDATE OR DELETE ON "answer_choice"
  FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
