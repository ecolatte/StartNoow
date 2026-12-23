-- 修改 autoScheduleEnabled 默认值为 false
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'user_ai_profiles'
    ) THEN
        ALTER TABLE "user_ai_profiles" ALTER COLUMN "autoScheduleEnabled" SET DEFAULT false;
    END IF;
END $$;

-- 将所有现有用户的 autoScheduleEnabled 重置为 false
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'user_ai_profiles'
    ) THEN
        UPDATE "user_ai_profiles" SET "autoScheduleEnabled" = false;
    END IF;
END $$;
