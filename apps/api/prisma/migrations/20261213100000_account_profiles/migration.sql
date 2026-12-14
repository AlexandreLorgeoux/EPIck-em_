-- One account carries three profiles (ticket #112). The spectator profile is
-- the base and needs no column; the player and admin profiles are enabled
-- from the account. `role` stays the profile currently in use.

ALTER TABLE "user"
  ADD COLUMN "player_profile" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "admin_profile" BOOLEAN NOT NULL DEFAULT false;

-- Existing accounts keep the profile they were using.
UPDATE "user" SET "player_profile" = true WHERE "role" = 'player';
UPDATE "user" SET "admin_profile" = true WHERE "role" = 'admin';
