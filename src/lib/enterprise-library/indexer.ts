import { prisma } from '@/lib/prisma'
import { generateEmbedding, vectorToString } from '@/lib/ai/embedding'

export async function indexKnowledgeChunks(input: {
  sourceId: string
  userId?: string
  workspaceId: string
}): Promise<{ success: boolean; indexed: number; error?: string }> {
  const chunks = await prisma.knowledgeChunk.findMany({
    where: { sourceId: input.sourceId },
    select: {
      id: true,
      content: true,
    },
    orderBy: { chunkIndex: 'asc' },
  })

  if (chunks.length === 0) {
    await prisma.knowledgeSource.update({
      where: { id: input.sourceId },
      data: { indexStatus: 'SKIPPED' },
    })
    return { success: true, indexed: 0 }
  }

  await prisma.knowledgeSource.update({
    where: { id: input.sourceId },
    data: { indexStatus: 'PROCESSING' },
  })

  let indexed = 0

  try {
    for (const chunk of chunks) {
      await prisma.knowledgeChunk.update({
        where: { id: chunk.id },
        data: { embeddingStatus: 'PROCESSING' },
      })

      try {
        const embedding = await generateEmbedding(chunk.content, {
          userId: input.userId,
          workspaceId: input.workspaceId,
        })
        const vectorStr = vectorToString(embedding)

        await prisma.$executeRaw`
          DELETE FROM knowledge_chunk_embeddings WHERE "chunkId" = ${chunk.id}
        `

        await prisma.$executeRaw`
          INSERT INTO knowledge_chunk_embeddings (id, "chunkId", content, embedding, "createdAt")
          VALUES (gen_random_uuid(), ${chunk.id}, ${chunk.content}, ${vectorStr}::vector, NOW())
        `

        await prisma.knowledgeChunk.update({
          where: { id: chunk.id },
          data: { embeddingStatus: 'COMPLETED' },
        })
        indexed += 1
      } catch (error) {
        console.error('[EnterpriseLibrary] Failed to index chunk:', chunk.id, error)
        await prisma.knowledgeChunk.update({
          where: { id: chunk.id },
          data: { embeddingStatus: 'FAILED' },
        })
      }
    }

    await prisma.knowledgeSource.update({
      where: { id: input.sourceId },
      data: {
        indexStatus: indexed > 0 ? 'COMPLETED' : 'FAILED',
      },
    })

    return { success: indexed > 0, indexed, error: indexed > 0 ? undefined : '索引失败' }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await prisma.knowledgeSource.update({
      where: { id: input.sourceId },
      data: {
        indexStatus: 'FAILED',
        lastError: message,
      },
    })
    return { success: false, indexed, error: message }
  }
}

