import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const workspaces = await prisma.workspace.findMany({
    select: { id: true },
  })

  for (const { id: workspaceId } of workspaces) {
    await prisma.$transaction(async (tx) => {
      // ----------------------------
      // Project numbers: p{number}
      // ----------------------------
      const maxProjectNumber = await tx.project.aggregate({
        where: { workspaceId },
        _max: { number: true },
      })
      let nextProjectNumber = maxProjectNumber._max.number ?? 0

      const projectsToBackfill = await tx.project.findMany({
        where: { workspaceId, number: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      })

      for (const p of projectsToBackfill) {
        nextProjectNumber += 1
        await tx.project.update({
          where: { id: p.id },
          data: { number: nextProjectNumber },
        })
      }

      if (projectsToBackfill.length > 0) {
        await tx.workspace.update({
          where: { id: workspaceId },
          data: { projectCounter: nextProjectNumber },
        })
      } else {
        // Keep counter in sync even if only legacy counter drifted
        const ws = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { projectCounter: true },
        })
        const desired = Math.max(ws?.projectCounter ?? 0, nextProjectNumber)
        if (desired !== (ws?.projectCounter ?? 0)) {
          await tx.workspace.update({
            where: { id: workspaceId },
            data: { projectCounter: desired },
          })
        }
      }

      // ----------------------------
      // Document numbers: d{number}
      // ----------------------------
      const maxDocumentNumber = await tx.document.aggregate({
        where: { workspaceId },
        _max: { number: true },
      })
      let nextDocumentNumber = maxDocumentNumber._max.number ?? 0

      const docsToBackfill = await tx.document.findMany({
        where: { workspaceId, number: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      })

      for (const d of docsToBackfill) {
        nextDocumentNumber += 1
        await tx.document.update({
          where: { id: d.id },
          data: { number: nextDocumentNumber },
        })
      }

      if (docsToBackfill.length > 0) {
        await tx.workspace.update({
          where: { id: workspaceId },
          data: { documentCounter: nextDocumentNumber },
        })
      } else {
        const ws = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { documentCounter: true },
        })
        const desired = Math.max(ws?.documentCounter ?? 0, nextDocumentNumber)
        if (desired !== (ws?.documentCounter ?? 0)) {
          await tx.workspace.update({
            where: { id: workspaceId },
            data: { documentCounter: desired },
          })
        }
      }

      // ----------------------------
      // Task counter sanity (t{number})
      // ----------------------------
      const maxTaskNumber = await tx.task.aggregate({
        where: { workspaceId },
        _max: { number: true },
      })

      const ws = await tx.workspace.findUnique({
        where: { id: workspaceId },
        select: { taskCounter: true },
      })
      const desiredTaskCounter = Math.max(ws?.taskCounter ?? 0, maxTaskNumber._max.number ?? 0)
      if (desiredTaskCounter !== (ws?.taskCounter ?? 0)) {
        await tx.workspace.update({
          where: { id: workspaceId },
          data: { taskCounter: desiredTaskCounter },
        })
      }
    }, { isolationLevel: 'Serializable' })

    // eslint-disable-next-line no-console
    console.log(`[backfill] workspace=${workspaceId} done`)
  }
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error(err)
    await prisma.$disconnect()
    process.exit(1)
  })

