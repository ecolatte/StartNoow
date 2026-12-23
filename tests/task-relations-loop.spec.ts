import { requiredEnv } from './env'
import { test, expect } from '@playwright/test'

const BASE_PATH = '/dashboard?view=my-tasks'
const USER_EMAIL = requiredEnv('E2E_EMAIL')
const USER_PASSWORD = requiredEnv('E2E_PASSWORD')

const uniqueId = () => `loop-test-${Date.now()}`

async function loginIfNeeded(page: import('@playwright/test').Page) {
    await page.goto(BASE_PATH, { waitUntil: 'domcontentloaded' })

    const emailInput = page.locator('input#email')
    if (await emailInput.isVisible().catch(() => false)) {
        await emailInput.fill(USER_EMAIL)
        await page.locator('input#password').fill(USER_PASSWORD)
        await page.getByRole('button', { name: /登录|Sign In|Sign in/i }).click()
    }

    await page.waitForURL(/\/dashboard/)
}

async function createTask(page: import('@playwright/test').Page, title: string) {
    // 简单的创建任务辅助函数
    // 假设已经打开了任务创建弹窗或有快捷方式，这里使用通用流程
    await page.getByRole('button', { name: '新增任务' }).click()
    const createDialog = page.getByRole('dialog')
    await createDialog.getByPlaceholder('任务标题').fill(title)
    // 提交
    await createDialog.getByRole('button', { name: '创建' }).click()
    await expect(createDialog).toBeHidden()
    // 等待任务在列表中出现
    await expect(page.getByText(title, { exact: true })).toBeVisible()
}

test('Verify Circular Dependency Detection (A->B->C->A)', async ({ page }) => {
    page.on('dialog', (dialog) => dialog.accept())

    await loginIfNeeded(page)

    const taskA = `TaskA-${uniqueId()}`
    const taskB = `TaskB-${uniqueId()}`
    const taskC = `TaskC-${uniqueId()}`

    // 1. 创建三个任务
    await createTask(page, taskA)
    await createTask(page, taskB)
    await createTask(page, taskC)

    // 2. 建立 A 阻塞 B
    // 打开 B 的详情
    await page.getByText(taskB, { exact: true }).click()
    // 找到关联区域 (假设有 "添加关联" 按钮)
    // 注意：以下选择器可能需要根据实际 UI 调整，基于假设的 Linear 风格 UI
    const relationButton = page.getByRole('button', { name: /关联|Relations/i })
    if (await relationButton.isVisible()) {
        await relationButton.click()
    } else {
        // 可能是上下文菜单或更多选项
        const moreOptions = page.locator('button[aria-label="更多操作"]').last()
        await moreOptions.click()
        await page.getByRole('menuitem', { name: /关联|Relations/i }).click()
    }

    // 在弹出的关联菜单中选择 "被阻塞于 (Blocked by)" -> 搜索 TaskA
    // 或者选择 "阻塞 (Blocks)" -> 搜索 ...
    // 这里假设我们给 TaskB 添加 "Blocked by TaskA"
    await page.getByRole('menuitem', { name: /被阻塞|Blocked by/i }).click()

    // 搜索 TaskA
    const searchInput = page.getByPlaceholder(/搜索|Search/i).last()
    await searchInput.fill(taskA)
    await page.getByText(taskA).first().click()

    // 验证关联建立成功
    await expect(page.getByText(`Blocked by ${taskA}`)).toBeVisible({ timeout: 5000 })
    // 关闭详情
    await page.keyboard.press('Escape')

    // 3. 建立 B 阻塞 C
    // 打开 C 的详情，添加 "Blocked by TaskB"
    await page.getByText(taskC, { exact: true }).click()
    // ... 重复添加关联的操作 ...
    // 简化: 假设操作路径一致
    await page.getByRole('button', { name: /关联|Relations/i }).click()
    await page.getByRole('menuitem', { name: /被阻塞|Blocked by/i }).click()
    await searchInput.fill(taskB)
    await page.getByText(taskB).first().click()
    await expect(page.getByText(`Blocked by ${taskB}`)).toBeVisible()
    await page.keyboard.press('Escape')

    // 4. 尝试建立 C 阻塞 A (构成循环)
    // 打开 A 的详情，添加 "Blocked by TaskC"
    await page.getByText(taskA, { exact: true }).click()
    await page.getByRole('button', { name: /关联|Relations/i }).click()
    await page.getByRole('menuitem', { name: /被阻塞|Blocked by/i }).click()
    await searchInput.fill(taskC)
    // 点击 TaskC
    await page.getByText(taskC).first().click()

    // 5. 验证结果
    // 期望：出现错误提示 Toast "会形成循环依赖" 或者操作无效
    // 如果出现 Toast
    const errorToast = page.getByText(/循环依赖|Circular dependency/i)

    // 如果能够检测到错误提示，测试通过
    // 如果关联成功显示 "Blocked by TaskC"，则测试失败（说明 Bug 存在）
    try {
        await expect(errorToast).toBeVisible({ timeout: 3000 })
    } catch (e) {
        // 检查是否关联成功了
        if (await page.getByText(`Blocked by ${taskC}`).isVisible()) {
            throw new Error('Critical Bug Found: Circular dependency A->B->C->A was allowed!')
        }
    }
})
