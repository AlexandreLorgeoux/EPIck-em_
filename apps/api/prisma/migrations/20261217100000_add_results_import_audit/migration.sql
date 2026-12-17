-- Importing match results from a file (ticket #117) is recorded in the audit log.

-- AlterEnum
ALTER TYPE "score_audit_action" ADD VALUE 'results_imported';

