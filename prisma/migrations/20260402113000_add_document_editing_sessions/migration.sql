-- CreateTable
CREATE TABLE "document_editing_sessions" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "editorId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_editing_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_editing_sessions_documentId_key" ON "document_editing_sessions"("documentId");

-- CreateIndex
CREATE INDEX "document_editing_sessions_editorId_idx" ON "document_editing_sessions"("editorId");

-- CreateIndex
CREATE INDEX "document_editing_sessions_lastHeartbeatAt_idx" ON "document_editing_sessions"("lastHeartbeatAt");

-- AddForeignKey
ALTER TABLE "document_editing_sessions"
ADD CONSTRAINT "document_editing_sessions_documentId_fkey"
FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_editing_sessions"
ADD CONSTRAINT "document_editing_sessions_editorId_fkey"
FOREIGN KEY ("editorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
