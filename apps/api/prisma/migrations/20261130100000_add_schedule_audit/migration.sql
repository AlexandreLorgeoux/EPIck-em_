-- A change of a match's start time is logged like a result (ticket #65)
ALTER TYPE "score_audit_action" ADD VALUE 'schedule_changed';
