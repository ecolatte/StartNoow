-- Move Skill registry toward system Skills + user-owned Skills.
-- Workspace scoped Skill rows are kept for compatibility, but the new primary
-- product model stores personal Skills by ownerUserId.

ALTER TABLE "skill_definitions"
  ADD COLUMN IF NOT EXISTS "ownerUserId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "skill_definitions_ownerUserId_slug_key"
  ON "skill_definitions"("ownerUserId", "slug");

CREATE INDEX IF NOT EXISTS "skill_definitions_ownerUserId_status_idx"
  ON "skill_definitions"("ownerUserId", "status");

DO $$ BEGIN
  ALTER TABLE "skill_definitions"
    ADD CONSTRAINT "skill_definitions_ownerUserId_fkey"
    FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
