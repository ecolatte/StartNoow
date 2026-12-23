import { requiredEnv } from './env'
import { PrismaClient } from '@prisma/client'
import { encode } from 'next-auth/jwt'
import { test, expect, type BrowserContext, type Page } from '@playwright/test'

const WORKSPACE_ID = requiredEnv('E2E_WORKSPACE_ID')
const WORKSPACE_NAME = requiredEnv('E2E_WORKSPACE_NAME')
const APP_ORIGIN = requiredEnv('PLAYWRIGHT_BASE_URL')
const SENDER = {
  email: requiredEnv('E2E_EMAIL'),
  displayName: requiredEnv('E2E_NAME'),
}
const RECIPIENT = {
  email: requiredEnv('E2E_RECIPIENT_EMAIL'),
  displayName: requiredEnv('E2E_RECIPIENT_NAME'),
}

const databaseUrl = requiredEnv('E2E_DATABASE_URL')
const authSecret = requiredEnv('E2E_AUTH_SECRET')

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: databaseUrl,
    },
  },
})

function uniqueId() {
  return `mention-${Date.now()}`
}

async function getUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      plan: true,
      onboardingCompleted: true,
      systemRole: true,
    },
  })
}

async function loginWithSession(page: Page, email: string, path: string) {
  const user = await getUserByEmail(email)

  if (!user) {
    throw new Error(`Seed user ${email} not found`)
  }

  const sessionToken = await encode({
    secret: authSecret,
    salt: 'authjs.session-token',
    token: {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: user.name,
      picture: user.avatarUrl,
      plan: user.plan,
      onboardingCompleted: user.onboardingCompleted,
      systemRole: user.systemRole,
    },
  })

  await page.context().addCookies([
    {
      name: 'authjs.session-token',
      value: sessionToken,
      url: APP_ORIGIN,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])

  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await page.waitForURL(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), { timeout: 20000 })
  await expect(page.getByRole('button', { name: new RegExp(WORKSPACE_NAME) }).first()).toBeVisible({ timeout: 20000 })
}

async function createWorkspaceTaskFixture() {
  const [sender, recipient, existingMaxTask] = await Promise.all([
    getUserByEmail(SENDER.email),
    getUserByEmail(RECIPIENT.email),
    prisma.task.findFirst({
      where: { workspaceId: WORKSPACE_ID },
      orderBy: { number: 'desc' },
      select: { number: true },
    }),
  ])

  if (!sender || !recipient) {
    throw new Error('Seed users for task mention test were not found')
  }

  const task = await prisma.task.create({
    data: {
      workspaceId: WORKSPACE_ID,
      number: (existingMaxTask?.number ?? 0) + 1,
      title: `任务评论 Mention 自测 ${uniqueId()}`,
      status: 'TODO',
      priority: 'NONE',
      creatorId: sender.id,
      assigneeId: recipient.id,
      assignees: {
        create: {
          userId: recipient.id,
        },
      },
    },
    select: {
      id: true,
      title: true,
    },
  })

  return {
    taskId: task.id,
    taskTitle: task.title,
  }
}

async function cleanupContext(context: BrowserContext | null) {
  if (!context) {
    return
  }

  await context.close()
}

test('mention notification: SSE push and guarded redirect work for shared docs', async ({ browser }) => {
  test.setTimeout(180000)

  const runId = uniqueId()
  const docTitle = `Mention 自测 ${runId}`
  const mentionText = `SSE mention self-test ${runId}`
  const expectedNotificationTitle = `${SENDER.displayName} @ 了你`
  const expectedNotificationContent = `${SENDER.displayName} 在文档《${docTitle}》中 @ 了你`

  let senderContext: BrowserContext | null = null
  let recipientContext: BrowserContext | null = null

  try {
    recipientContext = await browser.newContext()
    const recipientPage = await recipientContext.newPage()
    await loginWithSession(
      recipientPage,
      RECIPIENT.email,
      '/dashboard?view=notifications'
    )
    await recipientPage.getByRole('tab', { name: '消息' }).click()
    await recipientPage.waitForTimeout(1500)

    const notificationRows = recipientPage.locator('div.divide-y.divide-border\\/50 > div')
    const initialCount = await notificationRows.count()

    senderContext = await browser.newContext()
    const senderPage = await senderContext.newPage()
    await loginWithSession(
      senderPage,
      SENDER.email,
      `/dashboard?view=docs&id=${WORKSPACE_ID}`
    )

    await senderPage.getByRole('button', { name: '新建' }).click()
    await senderPage.getByRole('menuitem', { name: '新建文档' }).click()
    await senderPage.waitForURL(/\/dashboard\?view=doc&id=/, { timeout: 20000 })

    const createdDocUrl = new URL(senderPage.url())
    const createdDocId = createdDocUrl.searchParams.get('id')
    expect(createdDocId).toBeTruthy()

    const titleInput = senderPage.getByPlaceholder('输入文档标题...')
    await expect(titleInput).toBeVisible({ timeout: 20000 })
    await titleInput.fill(docTitle)
    await titleInput.blur()

    const editor = senderPage.locator('.ProseMirror').first()
    await expect(editor).toBeVisible({ timeout: 20000 })
    await editor.click()
    await senderPage.keyboard.type(`${mentionText} @${RECIPIENT.displayName}`)

    const mentionOption = senderPage.locator('button').filter({ hasText: RECIPIENT.email }).first()
    await expect(mentionOption).toBeVisible({ timeout: 10000 })
    await mentionOption.click()

    await titleInput.click()
    await expect(senderPage.getByText('已保存')).toBeVisible({ timeout: 15000 })

    await expect
      .poll(async () => await notificationRows.count(), {
        timeout: 20000,
        message: 'recipient notification list should update via SSE',
      })
      .toBe(initialCount + 1)

    const newestNotification = notificationRows.first()
    await expect(newestNotification).toContainText(expectedNotificationTitle)
    await expect(newestNotification).toContainText(expectedNotificationContent)

    await newestNotification.click()

    await recipientPage.waitForURL(new RegExp(`/dashboard\\?view=doc&id=${createdDocId}`), {
      timeout: 20000,
    })
    await expect(recipientPage.getByPlaceholder('输入文档标题...')).toHaveValue(docTitle)
  } finally {
    await cleanupContext(senderContext)
    await cleanupContext(recipientContext)
  }
})

test('mention notification: task comment supports member mention and redirect', async ({ browser }) => {
  test.setTimeout(180000)

  const taskFixture = await createWorkspaceTaskFixture()
  const runId = uniqueId()
  const commentText = `任务评论 mention self-test ${runId}`
  const expectedNotificationTitle = `${SENDER.displayName} @ 了你`
  const expectedNotificationContent = `${SENDER.displayName} 在任务「${taskFixture.taskTitle}」评论中 @ 了你`

  let senderContext: BrowserContext | null = null
  let recipientContext: BrowserContext | null = null

  try {
    recipientContext = await browser.newContext()
    const recipientPage = await recipientContext.newPage()
    await loginWithSession(recipientPage, RECIPIENT.email, '/dashboard?view=notifications')
    await recipientPage.getByRole('tab', { name: '消息' }).click()
    await recipientPage.waitForTimeout(1500)

    const notificationRows = recipientPage.locator('div.divide-y.divide-border\\/50 > div')
    const initialCount = await notificationRows.count()

    senderContext = await browser.newContext()
    const senderPage = await senderContext.newPage()
    await loginWithSession(
      senderPage,
      SENDER.email,
      `/dashboard?view=task-detail&id=${taskFixture.taskId}`
    )

    const commentInput = senderPage.getByPlaceholder('添加评论...').first()
    await expect(commentInput).toBeVisible({ timeout: 20000 })
    await commentInput.click()
    await senderPage.keyboard.type(`${commentText} @${RECIPIENT.displayName}`)

    const mentionOption = senderPage.locator('button').filter({ hasText: RECIPIENT.email }).first()
    await expect(mentionOption).toBeVisible({ timeout: 10000 })
    await mentionOption.click()

    const submitCommentButton = senderPage.getByTitle('发送评论')
    await expect(submitCommentButton).toBeEnabled({ timeout: 10000 })
    await submitCommentButton.click()

    const commentCard = senderPage.locator('[id^="task-comment-"]').first()
    await expect(commentCard).toContainText(commentText, { timeout: 15000 })
    await expect(commentCard).toContainText(RECIPIENT.displayName, { timeout: 15000 })

    await expect
      .poll(async () => {
        const latestComment = await prisma.taskComment.findFirst({
          where: { taskId: taskFixture.taskId },
          orderBy: { createdAt: 'desc' },
          select: { content: true },
        })

        return latestComment?.content || ''
      }, {
        timeout: 10000,
        message: 'stored task comment should encode member mention metadata',
      })
      .toContain('mention://member/')

    await expect
      .poll(async () => await notificationRows.count(), {
        timeout: 20000,
        message: 'recipient task-comment mention notification should update via SSE',
      })
      .toBe(initialCount + 1)

    const newestNotification = notificationRows.first()
    await expect(newestNotification).toContainText(expectedNotificationTitle)
    await expect(newestNotification).toContainText(expectedNotificationContent)

    await newestNotification.click()

    await recipientPage.waitForURL(new RegExp(`/dashboard\\?view=task-detail&id=${taskFixture.taskId}`), {
      timeout: 20000,
    })
    await expect(recipientPage.getByPlaceholder('任务标题')).toHaveValue(taskFixture.taskTitle, { timeout: 20000 })
    await expect(recipientPage.getByText(commentText)).toBeVisible({ timeout: 15000 })
  } finally {
    await cleanupContext(senderContext)
    await cleanupContext(recipientContext)
    await prisma.task.deleteMany({
      where: { id: taskFixture.taskId },
    })
  }
})

test.afterAll(async () => {
  await prisma.$disconnect()
})
