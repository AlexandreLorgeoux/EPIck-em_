-- The best-of of a round can change until it is played, and is logged
-- like the schedule (ticket #75)
ALTER TYPE "score_audit_action" ADD VALUE 'best_of_changed';
