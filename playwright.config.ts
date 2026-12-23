import { requiredEnv } from './tests/env'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 120000,
  expect: {
    timeout: 10000,
  },
  use: {
    baseURL: requiredEnv('PLAYWRIGHT_BASE_URL'),
    headless: true,
    browserName: 'chromium',

    viewport: { width: 1400, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  workers: 1,
  reporter: [['list']],
})
