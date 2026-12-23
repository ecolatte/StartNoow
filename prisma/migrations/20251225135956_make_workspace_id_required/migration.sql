/*
  Warnings:

  - Made the column `workspaceId` on table `projects` required. This step will fail if there are existing NULL values in that column.
  - Made the column `workspaceId` on table `tasks` required. This step will fail if there are existing NULL values in that column.

*/

-- 首先删除没有 workspaceId 的任务（这些是孤立数据）
DELETE FROM "tasks" WHERE "workspaceId" IS NULL;

-- 删除没有 workspaceId 的项目（这些是孤立数据）
DELETE FROM "projects" WHERE "workspaceId" IS NULL;

-- AlterTable: 将 workspaceId 设为必填
ALTER TABLE "projects" ALTER COLUMN "workspaceId" SET NOT NULL;

-- AlterTable: 将 workspaceId 设为必填
ALTER TABLE "tasks" ALTER COLUMN "workspaceId" SET NOT NULL;
