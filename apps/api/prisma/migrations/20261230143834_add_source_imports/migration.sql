-- CreateEnum
CREATE TYPE "source_import_status" AS ENUM ('previewed', 'running', 'succeeded', 'failed', 'undone');

-- AlterEnum
ALTER TYPE "score_audit_action" ADD VALUE 'tournament_imported';

-- CreateTable
CREATE TABLE "source_import" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "tournament_id" UUID,
    "requested_by" UUID NOT NULL,
    "external_ref" TEXT NOT NULL,
    "status" "source_import_status" NOT NULL DEFAULT 'running',
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "row_errors" JSONB,
    "error" TEXT,

    CONSTRAINT "source_import_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_record" (
    "id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_record_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "source_import_tournament_id_idx" ON "source_import"("tournament_id");

-- CreateIndex
CREATE INDEX "source_record_import_id_idx" ON "source_record"("import_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_record_source_id_entity_type_external_id_payload_has_key" ON "source_record"("source_id", "entity_type", "external_id", "payload_hash");

-- AddForeignKey
ALTER TABLE "source_import" ADD CONSTRAINT "source_import_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_import" ADD CONSTRAINT "source_import_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournament"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_import" ADD CONSTRAINT "source_import_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_record" ADD CONSTRAINT "source_record_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "source_import"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_record" ADD CONSTRAINT "source_record_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "source"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- What a source answered is raw data: it is never changed or removed, so an
-- import can be replayed (only the demo purge may delete, see
-- 20261209100000_allow_demo_purge)
CREATE TRIGGER "source_record_append_only" BEFORE UPDATE OR DELETE ON "source_record"
  FOR EACH ROW EXECUTE FUNCTION reject_raw_mutation();
