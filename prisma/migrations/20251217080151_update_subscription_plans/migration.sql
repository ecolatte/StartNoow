/*
  Warnings:

  - The values [ENTERPRISE] on the enum `SubscriptionPlan` will be removed. If these variants are still used in the database, this will fail.

*/

-- 先添加 users 表的新列（使用旧的枚举类型）
ALTER TABLE "users" ADD COLUMN "planExpiresAt" TIMESTAMP(3);

-- 添加 workspaces 表的新列
ALTER TABLE "workspaces" ADD COLUMN "planExpiresAt" TIMESTAMP(3);

-- AlterEnum: 更新枚举类型
BEGIN;
CREATE TYPE "SubscriptionPlan_new" AS ENUM ('FREE', 'PRO', 'TEAM', 'CUSTOM');

-- 更新 workspaces 表的 plan 列
ALTER TABLE "workspaces" ALTER COLUMN "plan" DROP DEFAULT;
ALTER TABLE "workspaces" ALTER COLUMN "plan" TYPE "SubscriptionPlan_new" USING ("plan"::text::"SubscriptionPlan_new");

-- 重命名枚举类型
ALTER TYPE "SubscriptionPlan" RENAME TO "SubscriptionPlan_old";
ALTER TYPE "SubscriptionPlan_new" RENAME TO "SubscriptionPlan";
DROP TYPE "SubscriptionPlan_old";

-- 恢复默认值
ALTER TABLE "workspaces" ALTER COLUMN "plan" SET DEFAULT 'FREE';
COMMIT;

-- 添加 users 表的 plan 列（使用新的枚举类型）
ALTER TABLE "users" ADD COLUMN "plan" "SubscriptionPlan" NOT NULL DEFAULT 'FREE';
