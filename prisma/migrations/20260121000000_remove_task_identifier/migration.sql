-- DropIndex
DROP INDEX IF EXISTS "tasks_identifier_idx";

-- AlterTable
ALTER TABLE "tasks" DROP COLUMN IF EXISTS "identifier";
