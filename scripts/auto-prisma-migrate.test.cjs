const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const script = path.resolve(__dirname, 'auto-prisma-migrate.cjs')

function run(envFile, args = [], overrides = {}) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'startnoow-migrate-'))
  try {
    fs.writeFileSync(path.join(cwd, '.env.local'), envFile)
    fs.mkdirSync(path.join(cwd, 'node_modules/prisma/build'), { recursive: true })
    fs.writeFileSync(path.join(cwd, 'node_modules/prisma/build/index.js'), 'console.log("MIGRATE_EXECUTED")')
    const env = { ...process.env, NODE_ENV: 'development' }
    for (const key of ['DATABASE_URL', 'SKIP_AUTO_MIGRATE', 'PRISMA_AUTO_MIGRATE']) delete env[key]
    const result = spawnSync(process.execPath, [script, ...args], { cwd, env: { ...env, ...overrides }, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    return result.stdout
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
}
const config = 'DATABASE_URL=postgresql://postgres:local@127.0.0.1:5443/startnoow\nPRISMA_AUTO_MIGRATE=false\n'
test('普通启动遵守 .env.local 中的关闭开关', () => {
  assert.match(run(config), /skipped by environment/)
  assert.doesNotMatch(run(config), /MIGRATE_EXECUTED/)
})
test('显式迁移命令允许执行迁移', () => {
  assert.match(run(config, ['--force']), /MIGRATE_EXECUTED/)
})
test('进程环境优先于配置文件', () => {
  assert.match(run(config, [], { PRISMA_AUTO_MIGRATE: 'true' }), /MIGRATE_EXECUTED/)
})
