import 'server-only'

import { createRequire } from 'module'
import path from 'path'
import { existsSync } from 'fs'
import { pathToFileURL } from 'url'

const nodeRequire = createRequire(import.meta.url)

let workerConfigured = false

function resolvePdfParseWorkerPath() {
  const pdfParseEntry = nodeRequire.resolve('pdf-parse')
  const baseDir = path.dirname(pdfParseEntry)
  const candidates = [
    path.join(baseDir, 'pdf.worker.mjs'),
    path.join(baseDir, '..', 'worker', 'pdf.worker.mjs'),
    path.join(baseDir, '..', '..', 'worker', 'pdf.worker.mjs'),
  ]

  const workerPath = candidates.find((candidate) => existsSync(candidate))
  if (!workerPath) {
    throw new Error('无法定位 pdf-parse worker 文件')
  }

  return workerPath
}

export function ensurePdfParseWorkerConfigured() {
  if (workerConfigured) {
    return
  }

  const { PDFParse } = nodeRequire('pdf-parse') as typeof import('pdf-parse')
  const workerPath = resolvePdfParseWorkerPath()
  PDFParse.setWorker(pathToFileURL(workerPath).href)
  workerConfigured = true
}
