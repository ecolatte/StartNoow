/**
 * AI 长期记忆工具 (Long-term Memory Tools)
 * 
 * 用于存储和检索用户偏好、习惯和个人信息
 * AI 可以在对话中调用这些工具来记住用户的偏好
 */

import { z } from 'zod/v4'
import {
    deleteUserMemory,
    formatUserMemoriesForPrompt,
    getUserMemoryPrompt,
    listUserMemories,
    upsertExplicitUserMemory,
    USER_MEMORY_CATEGORIES,
    USER_MEMORY_KEYS,
} from '@/lib/ai/user-memory'

// ============================================
// Schema 定义
// ============================================

// 记忆分类
export const MEMORY_CATEGORIES = {
    STYLE: USER_MEMORY_CATEGORIES.STYLE,           // 沟通风格偏好
    PREFERENCE: USER_MEMORY_CATEGORIES.PREFERENCE, // 功能偏好
    FACT: USER_MEMORY_CATEGORIES.FACT,             // 用户事实（如角色、技术栈）
    GENERAL: USER_MEMORY_CATEGORIES.GENERAL,       // 通用记忆
} as const

// 常用的记忆 key
export const MEMORY_KEYS = {
    COMMUNICATION_STYLE: USER_MEMORY_KEYS.COMMUNICATION_STYLE,  // 沟通风格：concise, detailed, structured
    ROLE: USER_MEMORY_KEYS.ROLE,                                  // 用户角色：PM, Developer, Designer
    TECH_STACK: USER_MEMORY_KEYS.TECH_STACK,                      // 技术栈偏好
    LANGUAGE: USER_MEMORY_KEYS.LANGUAGE,                          // 语言偏好
    FORMAT_PREFERENCE: USER_MEMORY_KEYS.FORMAT_PREFERENCE,        // 格式偏好：markdown, plain, structured
    AVOID_PATTERNS: USER_MEMORY_KEYS.AVOID_PATTERNS,              // 避免的模式：如 "不要用表格"
} as const

// 记住用户信息 Schema
const rememberUserFactSchema = z.object({
    key: z.string().describe(`
        记忆的键名，用于唯一标识这条记忆。
        常用键名：
        - communication_style: 沟通风格（concise/detailed/technical）
        - role: 用户角色（PM/Developer/Designer）
        - tech_stack: 技术栈偏好
        - format_preference: 格式偏好
        - avoid_patterns: 用户不喜欢的模式
        也可以使用自定义键名，如 "favorite_framework"
    `),
    value: z.string().describe('要记住的内容，如 "用户喜欢简洁的回复" 或 "React + TypeScript"'),
    category: z.enum(['style', 'preference', 'fact', 'general'])
        .optional()
        .default('general')
        .describe('记忆分类：style(风格)、preference(偏好)、fact(事实)、general(通用)'),
})

// 获取用户偏好 Schema
const getUserPreferencesSchema = z.object({
    category: z.enum(['style', 'preference', 'fact', 'general', 'all'])
        .optional()
        .default('all')
        .describe('要获取的记忆分类，all 表示获取全部'),
})

// 删除记忆 Schema
const forgetUserFactSchema = z.object({
    key: z.string().describe('要删除的记忆键名'),
})

// ============================================
// 执行函数
// ============================================

/**
 * 存储用户记忆
 */
async function executeRememberUserFact(
    params: z.infer<typeof rememberUserFactSchema>,
    userId: string
) {
    const { key, value, category } = params

    try {
        const preference = await upsertExplicitUserMemory({
            userId,
            key,
            value,
            category,
            source: 'tool',
        })

        return {
            success: true,
            message: `已记住：${key} = "${value}"`,
            preference: {
                key: preference.key,
                value: preference.value,
                category: preference.category,
            },
        }
    } catch (error) {
        console.error('[Memory] Failed to save user fact:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '保存记忆失败',
        }
    }
}

/**
 * 获取用户所有偏好
 */
async function executeGetUserPreferences(
    params: z.infer<typeof getUserPreferencesSchema>,
    userId: string
) {
    const { category } = params

    try {
        const preferences = await listUserMemories({
            userId,
            category,
        })

        return {
            success: true,
            preferences: preferences.map((p: { key: string; value: string; category: string; updatedAt: Date }) => ({
                key: p.key,
                value: p.value,
                category: p.category,
                updatedAt: p.updatedAt.toISOString(),
            })),
            count: preferences.length,
        }
    } catch (error) {
        console.error('[Memory] Failed to get user preferences:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '获取记忆失败',
            preferences: [],
        }
    }
}

/**
 * 删除用户记忆
 */
async function executeForgetUserFact(
    params: z.infer<typeof forgetUserFactSchema>,
    userId: string
) {
    const { key } = params

    try {
        await deleteUserMemory({ userId, key })

        return {
            success: true,
            message: `已删除记忆：${key}`,
        }
    } catch (error) {
        console.error('[Memory] Failed to delete user fact:', error)
        return {
            success: false,
            error: error instanceof Error ? error.message : '删除记忆失败',
        }
    }
}

// ============================================
// 工具导出（用于 AI 调用）
// ============================================

/**
 * 创建带有用户 ID 绑定的记忆工具
 * 在 API route 中调用，传入当前用户 ID
 */
export function createMemoryTools(userId: string) {
    return {
        rememberUserFact: {
            description: `记住用户的偏好或事实，用于未来的对话。
            
当用户明确表达偏好时调用此工具，例如：
- "我喜欢简洁的回复" → rememberUserFact({ key: "communication_style", value: "concise", category: "style" })
- "我是产品经理" → rememberUserFact({ key: "role", value: "Product Manager", category: "fact" })
- "不要用 markdown 表格" → rememberUserFact({ key: "avoid_patterns", value: "no markdown tables", category: "preference" })
- "我主要用 React" → rememberUserFact({ key: "tech_stack", value: "React", category: "fact" })

⚠️ 仅在用户明确表达偏好时调用，不要猜测或假设。`,
            inputSchema: rememberUserFactSchema,
            execute: async (params: z.infer<typeof rememberUserFactSchema>) => {
                return executeRememberUserFact(params, userId)
            },
        },

        getUserPreferences: {
            description: `获取当前用户的所有记忆/偏好。
            
用于：
- 了解用户的沟通风格偏好
- 查看用户的角色和背景
- 检查用户之前设置的偏好

通常不需要显式调用，系统会在对话开始时自动注入用户偏好。`,
            inputSchema: getUserPreferencesSchema,
            execute: async (params: z.infer<typeof getUserPreferencesSchema>) => {
                return executeGetUserPreferences(params, userId)
            },
        },

        forgetUserFact: {
            description: `删除用户的某条记忆。
            
当用户说"忘记我的 XXX 偏好"或"删除我的 XXX 设置"时调用。`,
            inputSchema: forgetUserFactSchema,
            execute: async (params: z.infer<typeof forgetUserFactSchema>) => {
                return executeForgetUserFact(params, userId)
            },
        },
    }
}

// ============================================
// 辅助函数（用于 API route）
// ============================================

/**
 * 获取用户偏好并格式化为 System Prompt 部分
 */
export async function getUserMemoriesForPrompt(userId: string): Promise<string> {
    try {
        return getUserMemoryPrompt(userId)
    } catch (error) {
        console.error('[Memory] Failed to get user memories for prompt:', error)
        return ''
    }
}

export { formatUserMemoriesForPrompt }

/**
 * 自动记忆指令（添加到 System Prompt）
 */
export const AUTO_MEMORY_INSTRUCTION = `
## 自动记忆规则 (Auto Memory)

当用户明确表达以下类型的偏好时，调用 \`rememberUserFact\` 工具保存：

| 用户说 | 调用 |
|--------|------|
| "我喜欢简洁的回复" | rememberUserFact({ key: "communication_style", value: "concise" }) |
| "我是产品经理" | rememberUserFact({ key: "role", value: "Product Manager" }) |
| "不要用表格" | rememberUserFact({ key: "avoid_patterns", value: "no tables" }) |
| "我主要用 React" | rememberUserFact({ key: "tech_stack", value: "React" }) |
| "请用英文回复" | rememberUserFact({ key: "language", value: "English" }) |

⚠️ 仅在用户**明确**表达偏好时保存，不要猜测或假设。
保存后简短确认："已记住您的偏好：XXX"
`
