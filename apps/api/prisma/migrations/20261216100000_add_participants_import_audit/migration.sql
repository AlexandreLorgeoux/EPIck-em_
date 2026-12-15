-- Importing participants from a file (ticket #116) is recorded in the audit log.

-- AlterEnum
ALTER TYPE "score_audit_action" ADD VALUE 'participants_imported';

