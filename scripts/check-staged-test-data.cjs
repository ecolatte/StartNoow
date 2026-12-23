#!/usr/bin/env node
'use strict'

const { execFileSync } = require('node:child_process')

const ALLOWED_PATH_PATTERNS = [
  /^\.githooks\/pre-commit$/,
  /^scripts\/check-staged-test-data\.cjs$/,
  /^tests\//,
  /^src\/.*\/__tests__\//,
  /^src\/.*\.(test|spec)\.[cm]?[jt]sx?$/i,
  /^scripts\/test-fixtures\//,
  /^docs\//,
]

const DUMP_PATH_PATTERNS = [
  /(^|\/)(data_)?dump[^/]*\.(sql|dump|backup)$/i,
  /(^|\/)[^/]*_dump[^/]*\.(sql|dump|backup)$/i,
  /^database\/recovery\/.*\.(sql|dump|backup)$/i,
  /^database\/.*\.(dump|backup)$/i,
]

const PROTECTED_DATA_TABLES = [
  'invoices',
  'invoice_files',
  'invoice_extraction_jobs',
  'invoice_drafts',
  'invoice_events',
  'transactions',
  'projects',
  'tasks',
  'documents',
  'clients',
  'workspaces',
  'workspace_members',
  'users',
]

const SUSPICIOUS_PATTERNS = [
  { label: '测试账号邮箱', regex: /\btest\d*@example\.com\b/i },
  { label: '系统测试账号', regex: /\bsystem_test@example\.com\b/i },
  { label: '测试工作区/测试团队', regex: /(测试团队|测试工作区|用于测试的团队工作空间)/ },
  { label: '明显测试标记', regex: /\b(dummy|mock|sample|fixture)\b/i },
]

const MAX_TEXT_BYTES = 5 * 1024 * 1024

function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: options.encoding ?? 'utf8',
    maxBuffer: options.maxBuffer ?? 50 * 1024 * 1024,
  })
}

function getStagedFiles() {
  const output = git(['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'])
  return output.split('\0').filter(Boolean)
}

function isAllowedPath(filePath) {
  const normalized = filePath.replace(/\\/g, '/')
  return ALLOWED_PATH_PATTERNS.some((pattern) => pattern.test(normalized))
}

function isLikelyText(buffer) {
  if (buffer.includes(0)) return false
  return true
}

function readStagedFile(filePath) {
  try {
    const buffer = execFileSync('git', ['show', `:${filePath}`], {
      encoding: 'buffer',
      maxBuffer: MAX_TEXT_BYTES + 1024,
    })

    if (buffer.length > MAX_TEXT_BYTES || !isLikelyText(buffer)) {
      return null
    }

    return buffer.toString('utf8')
  } catch {
    return null
  }
}

function hasAllowMarker(content) {
  return /test-data-guard:\s*allow\s+-\s*\S+/i.test(content)
}

function protectedTableRegex(statement) {
  const tableGroup = PROTECTED_DATA_TABLES.join('|')
  return new RegExp(
    `${statement}\\s+(?:public\\.)?["']?(?:${tableGroup})["']?\\b`,
    'i',
  )
}

function findLine(content, regex) {
  const lines = content.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    if (regex.test(lines[index])) {
      return index + 1
    }
  }
  return 1
}

function addFinding(findings, filePath, line, reason, detail) {
  findings.push({
    filePath,
    line,
    reason,
    detail,
  })
}

function scanFile(filePath) {
  const normalized = filePath.replace(/\\/g, '/')
  const findings = []

  if (isAllowedPath(normalized)) {
    return findings
  }

  if (DUMP_PATH_PATTERNS.some((pattern) => pattern.test(normalized))) {
    addFinding(
      findings,
      normalized,
      1,
      '数据库 dump/恢复文件不能提交',
      '请删除该文件，或改为放在本地备份目录、对象存储、受控运维备份中。',
    )
  }

  const content = readStagedFile(filePath)
  if (!content || hasAllowMarker(content)) {
    return findings
  }

  const insertRegex = protectedTableRegex('INSERT\\s+INTO')
  if (insertRegex.test(content)) {
    addFinding(
      findings,
      normalized,
      findLine(content, insertRegex),
      '发现业务表 INSERT 数据',
      '业务表数据不应随代码提交。请删除测试数据，只保留 schema、迁移结构或受控配置 seed。',
    )
  }

  const copyRegex = protectedTableRegex('COPY')
  if (copyRegex.test(content)) {
    addFinding(
      findings,
      normalized,
      findLine(content, copyRegex),
      '发现业务表 COPY 数据',
      'COPY 数据通常来自数据库 dump，提交前应删除。',
    )
  }

  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.regex.test(content)) {
      addFinding(
        findings,
        normalized,
        findLine(content, pattern.regex),
        `发现${pattern.label}`,
        '如果这是单元测试或 fixture，请放到 tests、__tests__ 或 scripts/test-fixtures 目录；否则请删除。',
      )
    }
  }

  return findings
}

function main() {
  const files = getStagedFiles()
  const findings = files.flatMap(scanFile)

  if (findings.length === 0) {
    return
  }

  const lines = [
    '',
    '提交已被阻止：发现疑似测试数据或数据库 dump。',
    '',
    ...findings.map((finding) => {
      const location = `${finding.filePath}:${finding.line}`
      return `- ${location} ${finding.reason}。${finding.detail}`
    }),
    '',
    '处理方式：删除这些测试数据后重新 git add；确认为测试专用 fixture 时，请移动到测试目录。',
    '极少数受控配置 seed 可在文件中加入 test-data-guard: allow - <原因>，但不要用于业务数据。',
    '',
  ]

  process.stderr.write(`${lines.join('\n')}\n`)
  process.exit(1)
}

main()
