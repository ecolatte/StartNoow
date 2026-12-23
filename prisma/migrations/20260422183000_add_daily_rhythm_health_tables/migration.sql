DO $$ BEGIN
  CREATE TYPE "DailyRhythmZone" AS ENUM (
    'OVERLOAD',
    'HIGH_PRESSURE',
    'HEALTHY',
    'RECOVERY',
    'UNDER_RHYTHM'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "DailyRhythmContextType" AS ENUM (
    'STANDARD_WORKDAY',
    'NATURAL_RECOVERY_DAY',
    'COOLDOWN',
    'SPRINT_WINDOW',
    'ANOMALOUS_DATA'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CooldownStatus" AS ENUM (
    'ACTIVE',
    'ENDED',
    'CANCELED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CooldownTriggerType" AS ENUM (
    'CONSECUTIVE_OVERLOAD',
    'HIGH_PRESSURE_DENSITY',
    'HIGH_PRESSURE_AVERAGE',
    'RECOVERY_INTRUSION'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CalendarDayType" AS ENUM (
    'WORKDAY',
    'WEEKEND',
    'HOLIDAY',
    'OPTIONAL_REST',
    'OPTIONAL_WORKDAY'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CalendarDaySource" AS ENUM (
    'SYSTEM',
    'MANUAL'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "user_daily_rhythms" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "offsetScore" INTEGER NOT NULL,
  "baseZone" "DailyRhythmZone" NOT NULL,
  "effectiveZone" "DailyRhythmZone" NOT NULL,
  "contextType" "DailyRhythmContextType" NOT NULL,
  "rawLoad" DOUBLE PRECISION NOT NULL,
  "baselineLoad14d" DOUBLE PRECISION NOT NULL,
  "reasonTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "signalJson" JSONB,
  "actionJson" JSONB,
  "modelVersion" TEXT NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_daily_rhythms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "user_cooldown_windows" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "status" "CooldownStatus" NOT NULL DEFAULT 'ACTIVE',
  "triggerType" "CooldownTriggerType" NOT NULL,
  "triggerSnapshotJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_cooldown_windows_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "workspace_calendar_days" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "dayType" "CalendarDayType" NOT NULL,
  "source" "CalendarDaySource" NOT NULL DEFAULT 'SYSTEM',
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workspace_calendar_days_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_daily_rhythms_workspaceId_userId_date_key"
ON "user_daily_rhythms"("workspaceId", "userId", "date");

CREATE INDEX IF NOT EXISTS "user_daily_rhythms_userId_date_idx"
ON "user_daily_rhythms"("userId", "date");

CREATE INDEX IF NOT EXISTS "user_daily_rhythms_workspaceId_date_idx"
ON "user_daily_rhythms"("workspaceId", "date");

CREATE INDEX IF NOT EXISTS "user_daily_rhythms_workspaceId_contextType_date_idx"
ON "user_daily_rhythms"("workspaceId", "contextType", "date");

CREATE INDEX IF NOT EXISTS "user_cooldown_windows_workspaceId_userId_status_idx"
ON "user_cooldown_windows"("workspaceId", "userId", "status");

CREATE INDEX IF NOT EXISTS "user_cooldown_windows_workspaceId_startDate_endDate_idx"
ON "user_cooldown_windows"("workspaceId", "startDate", "endDate");

CREATE UNIQUE INDEX IF NOT EXISTS "workspace_calendar_days_workspaceId_date_key"
ON "workspace_calendar_days"("workspaceId", "date");

CREATE INDEX IF NOT EXISTS "workspace_calendar_days_workspaceId_dayType_date_idx"
ON "workspace_calendar_days"("workspaceId", "dayType", "date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_daily_rhythms_workspaceId_fkey'
  ) THEN
    ALTER TABLE "user_daily_rhythms"
    ADD CONSTRAINT "user_daily_rhythms_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_daily_rhythms_userId_fkey'
  ) THEN
    ALTER TABLE "user_daily_rhythms"
    ADD CONSTRAINT "user_daily_rhythms_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_cooldown_windows_workspaceId_fkey'
  ) THEN
    ALTER TABLE "user_cooldown_windows"
    ADD CONSTRAINT "user_cooldown_windows_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_cooldown_windows_userId_fkey'
  ) THEN
    ALTER TABLE "user_cooldown_windows"
    ADD CONSTRAINT "user_cooldown_windows_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspace_calendar_days_workspaceId_fkey'
  ) THEN
    ALTER TABLE "workspace_calendar_days"
    ADD CONSTRAINT "workspace_calendar_days_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
