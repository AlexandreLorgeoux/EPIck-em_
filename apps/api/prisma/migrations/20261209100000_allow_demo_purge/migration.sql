-- Demo data (ticket #88): the demo seed starts over on each run, so it
-- must remove its own tournaments, results and history included. A
-- transaction that sets `app.purge` may delete rows of the append-only
-- tables; updates stay refused, and nothing else sets it (see
-- apps/api/src/seed/demo-purge.ts)

CREATE OR REPLACE FUNCTION reject_raw_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.purge', true) IS NOT DISTINCT FROM 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only: insert a new match_result version instead', TG_TABLE_NAME;
END;
$$;

CREATE OR REPLACE FUNCTION reject_history_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.purge', true) IS NOT DISTINCT FROM 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only history: entries are never changed or deleted', TG_TABLE_NAME;
END;
$$;
