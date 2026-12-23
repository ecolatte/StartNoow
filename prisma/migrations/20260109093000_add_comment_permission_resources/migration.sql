DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_type WHERE typname = 'PermissionResource'
    ) THEN
        CREATE TYPE "PermissionResource" AS ENUM (
            'WORKSPACE',
            'PROJECT',
            'TASK',
            'DOCUMENT',
            'TRANSACTION',
            'INVOICE',
            'MEMBER',
            'UPDATE',
            'SETTINGS',
            'CLIENT',
            'NAVIGATION'
        );
    END IF;
END $$;

-- AlterEnum: Add comment resources to PermissionResource
ALTER TYPE "PermissionResource" ADD VALUE IF NOT EXISTS 'TASK_COMMENT';
ALTER TYPE "PermissionResource" ADD VALUE IF NOT EXISTS 'UPDATE_COMMENT';
