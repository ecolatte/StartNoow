import { requiredEnv } from './env'
import { test, expect } from '@playwright/test'

const BASE_PATH = '/dashboard?view=my-tasks'
const USER_EMAIL = requiredEnv('E2E_EMAIL')
const USER_PASSWORD = requiredEnv('E2E_PASSWORD')

const uniqueId = () => `qa-${Date.now()}`
const submitShortcut = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter'

async function loginIfNeeded(page: import('@playwright/test').Page) {
  await page.goto(BASE_PATH, { waitUntil: 'domcontentloaded' })

  const emailInput = page.locator('input#email')
  if (await emailInput.isVisible().catch(() => false)) {
    await emailInput.fill(USER_EMAIL)
    await page.locator('input#password').fill(USER_PASSWORD)
    await page.getByRole('button', { name: /登录|Sign In|Sign in/i }).click()
  }

  await page.waitForURL(/\/dashboard/)
  await expect(page.getByRole('heading', { name: '任务' })).toBeVisible()
}

async function pickTodayInOpenCalendar(page: import('@playwright/test').Page) {
  const today = String(new Date().getDate())
  const popover = page.locator('[data-radix-popper-content-wrapper]').last()
  await expect(popover).toBeVisible()
  const dayButton = popover.getByRole('button', { name: today, exact: true }).first()
  await dayButton.click()
}

test('task module: create task, update attributes, subtask, comments', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())

  await loginIfNeeded(page)

  const taskTitle = `任务-${uniqueId()}`
  const subtaskTitle = `子任务-${uniqueId()}`
  const commentText = `评论-${uniqueId()}`

  await page.getByRole('button', { name: '新增任务' }).click()
  const createDialog = page.getByRole('dialog')

  await createDialog.getByPlaceholder('任务标题').fill(taskTitle)

  await createDialog.getByText('未启动', { exact: true }).click()
  await page.getByRole('menuitem', { name: '进行中' }).click()

  await createDialog.getByText('优先级', { exact: true }).click()
  await page.getByRole('menuitem', { name: '高' }).click()

  await createDialog.getByRole('button', { name: '创建' }).click()
  await expect(createDialog).toBeHidden()

  const createdTaskRow = page.getByText(taskTitle, { exact: true })
  await expect(createdTaskRow).toBeVisible()
  await createdTaskRow.click()

  await expect(page.getByPlaceholder('任务标题')).toHaveValue(taskTitle)

  const statusRow = page.getByText('状态', { exact: true }).locator('..')
  await expect(statusRow).toContainText('进行中')

  const priorityRow = page.getByText('优先级', { exact: true }).locator('..')
  await expect(priorityRow).toContainText('高')

  const assigneeRow = page.getByText('负责人', { exact: true }).locator('..')
  await assigneeRow.getByRole('button').click()
  const assigneePopover = page.locator('div').filter({ has: page.getByPlaceholder('搜索成员...') }).last()
  const firstMemberButton = assigneePopover.locator('button').first()
  await expect(firstMemberButton).toBeVisible()
  await firstMemberButton.click()
  await expect(assigneeRow).not.toContainText('指派')

  const startDateRow = page.getByText('开始日期', { exact: true }).locator('..')
  await startDateRow.getByRole('button').click()
  await pickTodayInOpenCalendar(page)
  await expect(startDateRow).not.toContainText('空')

  const dueDateRow = page.getByText('结束日期', { exact: true }).locator('..')
  await dueDateRow.getByRole('button').click()
  await pickTodayInOpenCalendar(page)
  await expect(dueDateRow).not.toContainText('空')

  const reminderRow = page.getByText('提醒', { exact: true }).locator('..')
  await reminderRow.getByRole('button').click()
  await pickTodayInOpenCalendar(page)
  await expect(reminderRow).not.toContainText('空')

  await page.locator('body').click({ position: { x: 12, y: 12 } })
  await page.keyboard.press('c')

  let subtaskDialog = page.getByRole('dialog')
  if (!(await subtaskDialog.isVisible().catch(() => false))) {
    const subtaskQuickButton = page.getByText('新建子任务...', { exact: true })
    if (await subtaskQuickButton.isVisible().catch(() => false)) {
      await subtaskQuickButton.click()
    } else {
      const subtaskHeader = page.getByText('子任务', { exact: true }).locator('..')
      await subtaskHeader.locator('button').last().click()
    }
    subtaskDialog = page.getByRole('dialog')
  }
  await subtaskDialog.getByPlaceholder('任务标题').fill(subtaskTitle)
  await subtaskDialog.getByRole('button', { name: '创建' }).click()
  await expect(subtaskDialog).toBeHidden()
  await expect(page.getByText(subtaskTitle, { exact: true })).toBeVisible()

  const commentBox = page.getByPlaceholder('添加评论...')
  await commentBox.fill(commentText)
  await page.keyboard.press(submitShortcut)
  await expect(page.getByText(commentText, { exact: true })).toBeVisible()

  const commentCard = page.getByText(commentText, { exact: true }).locator('..').locator('..')
  await commentCard.hover()
  await commentCard.locator('button').first().click()
  await expect(page.getByText(commentText, { exact: true })).toBeHidden()
})
