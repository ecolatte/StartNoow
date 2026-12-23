-- Enterprise Library full-text search indexes.
-- Use expression indexes so Prisma schema does not need generated tsvector fields.

CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE INDEX IF NOT EXISTS "knowledge_sources_fulltext_idx"
ON "knowledge_sources"
USING GIN (
  to_tsvector(
    'pg_catalog.simple'::regconfig,
    coalesce("title", '') || ' ' ||
    coalesce("description", '') || ' ' ||
    coalesce("summary", '') || ' ' ||
    coalesce("extractedText", '')
  )
);

CREATE INDEX IF NOT EXISTS "knowledge_sources_text_trgm_idx"
ON "knowledge_sources"
USING GIN (
  (
    coalesce("title", '') || ' ' ||
    coalesce("description", '') || ' ' ||
    coalesce("summary", '') || ' ' ||
    coalesce("extractedText", '')
  ) gin_trgm_ops
);

CREATE INDEX IF NOT EXISTS "knowledge_chunks_text_trgm_idx"
ON "knowledge_chunks"
USING GIN (
  (
    coalesce("content", '') || ' ' ||
    coalesce("summary", '') || ' ' ||
    coalesce("sectionTitle", '') || ' ' ||
    coalesce("sheetName", '')
  ) gin_trgm_ops
);

CREATE INDEX IF NOT EXISTS "knowledge_chunks_fulltext_idx"
ON "knowledge_chunks"
USING GIN (
  to_tsvector(
    'pg_catalog.simple'::regconfig,
    coalesce("content", '') || ' ' ||
    coalesce("summary", '') || ' ' ||
    coalesce("sectionTitle", '') || ' ' ||
    coalesce("sheetName", '')
  )
);
