-- CreateEnum
CREATE TYPE "AiOperationStatus" AS ENUM ('APPLIED', 'UNDOING', 'UNDONE', 'FAILED');

-- CreateTable
CREATE TABLE "ai_operations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sessionId" TEXT,
    "toolName" TEXT NOT NULL,
    "status" "AiOperationStatus" NOT NULL DEFAULT 'APPLIED',
    "undoable" BOOLEAN NOT NULL DEFAULT true,
    "undoWindowEndsAt" TIMESTAMP(3),
    "metadata" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "undoneAt" TIMESTAMP(3),

    CONSTRAINT "ai_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_operation_mutations" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "mutationType" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "rollback" JSONB NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_operation_mutations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_operations_userId_workspaceId_status_createdAt_idx" ON "ai_operations"("userId", "workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ai_operations_sessionId_createdAt_idx" ON "ai_operations"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_operations_toolName_createdAt_idx" ON "ai_operations"("toolName", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_operation_mutations_operationId_order_key" ON "ai_operation_mutations"("operationId", "order");

-- CreateIndex
CREATE INDEX "ai_operation_mutations_operationId_idx" ON "ai_operation_mutations"("operationId");

-- AddForeignKey
ALTER TABLE "ai_operations" ADD CONSTRAINT "ai_operations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_operations" ADD CONSTRAINT "ai_operations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_operation_mutations" ADD CONSTRAINT "ai_operation_mutations_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "ai_operations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
