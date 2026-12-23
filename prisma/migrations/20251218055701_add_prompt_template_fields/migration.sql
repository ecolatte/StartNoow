-- AlterTable
ALTER TABLE "prompt_templates" ADD COLUMN     "category" TEXT NOT NULL DEFAULT '通用',
ADD COLUMN     "description" TEXT,
ADD COLUMN     "displayName" TEXT;
