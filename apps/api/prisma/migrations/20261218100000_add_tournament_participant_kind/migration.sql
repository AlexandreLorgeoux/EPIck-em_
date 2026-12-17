-- Solo or team per tournament (ticket #113); null keeps the game's, so
-- existing tournaments do not change
ALTER TABLE "tournament" ADD COLUMN "participant_kind" "participant_kind";
