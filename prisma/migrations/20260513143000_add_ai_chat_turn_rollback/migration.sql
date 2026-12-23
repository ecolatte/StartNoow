ALTER TABLE "sub_agent_messages" ADD COLUMN "turnId" TEXT;
ALTER TABLE "ai_operations" ADD COLUMN "turnId" TEXT;

CREATE INDEX "sub_agent_messages_sessionId_turnId_createdAt_idx" ON "sub_agent_messages"("sessionId", "turnId", "createdAt");
CREATE INDEX "ai_operations_sessionId_turnId_createdAt_idx" ON "ai_operations"("sessionId", "turnId", "createdAt");
