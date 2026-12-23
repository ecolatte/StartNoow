import { type ContextBlock } from '@/lib/ai/mentions'
import { AUTO_MEMORY_INSTRUCTION } from '@/lib/ai/memory-tools'
import { DEFAULT_ASSISTANT_PROMPT } from './assistant-prompt'
import { formatDateTimeWithChineseWeekday } from '@/lib/chinese-weekday'

// 获取当前时间字符串
export function getCurrentTimeStr(): { display: string; iso: string } {
    const now = new Date()
    const display = formatDateTimeWithChineseWeekday(now)
    return { display, iso: now.toISOString() }
}

function buildEntityContextSections(entityContexts: ContextBlock[]): string {
    return entityContexts.map(ctx => {
        const dataLines = Object.entries(ctx.data)
            .filter(([_, v]) => v !== undefined && v !== null)
            .map(([k, v]) => `  - ${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
            .join('\n')
        return `### @${ctx.type}: ${ctx.name} (ID: ${ctx.id})\n${dataLines}`
    }).join('\n\n')
}

export function buildAiMemberInterventionSection(entityContexts?: ContextBlock[]): string {
    const aiMemberContexts = (entityContexts ?? []).filter(ctx => ctx.type === 'agent')
    if (aiMemberContexts.length === 0) {
        return ''
    }

    const aiMemberLines = aiMemberContexts.map(ctx => {
        const roleTitle = typeof ctx.data.roleTitle === 'string' ? ctx.data.roleTitle.trim() : ''
        const description = typeof ctx.data.description === 'string' ? ctx.data.description.trim() : ''
        const details = [
            roleTitle ? `岗位：${roleTitle}` : null,
            description ? `职责：${description}` : null,
        ].filter(Boolean).join('；')

        return details
            ? `- ${ctx.name}（${details}）`
            : `- ${ctx.name}`
    }).join('\n')

    return [
        '##智能成员介入请求',
        '⚠️ 用户在当前回合通过 @智能成员 发起真实介入请求，不要把这些智能成员只当作普通上下文标签。',
        '你必须优先按被点名智能成员的岗位职责介入并回应当前问题；如果同时点名多名智能成员，由最贴近当前问题的成员主导回复，并吸收其他成员视角。',
        '如果信息不足，先说明缺口，再提出最少必要的补充问题。',
        '本轮被点名的智能成员：',
        aiMemberLines,
    ].join('\n')
}

/**
 * 构建完整的 System Prompt
 * 整合默认助手提示词 + 通用工具指令 + 上下文
 */
export function buildSystemPrompt(
    options: {
        context?: string
        contextData?: Record<string, unknown>
        entityContexts?: ContextBlock[]
        currentPath?: string
        currentQueryParams?: Record<string, unknown>
        contextId?: string
        activeDocContent?: string
        activeDocInfo?: { isEmpty: boolean; charCount: number; hasSelection: boolean; selectedText?: string; htmlStructure?: string }
        activeContext?: { type: string; id: string; name: string }
        userMemoriesPrompt?: string
        lastCreatedTask?: { id: string; title: string }
    }
): string {
    const time = getCurrentTimeStr()

    // 基础助手提示词
    let prompt = DEFAULT_ASSISTANT_PROMPT

    // 添加时间信息
    prompt += `\n\n## ⏰ 当前时间\n${time.display} (ISO: ${time.iso})

**时间解析规则：**
- "下午3点" → 今天 15:00，即 ${time.iso.split('T')[0]}T15:00:00+08:00
- "明天上午10点" → 明天 10:00
- "下周一" → 下周一 00:00
- 所有时间必须转换为 ISO 8601 格式（带时区）
- 如果用户只说时间不说日期，默认为今天`

    // 添加通用工具使用规则
    prompt += `\n
## 核心原则：执行优先
1. 用户给指令 → 直接调用工具执行，不要解释
2. 执行完成 → 简短确认即可
3. 不确定时 → 先执行最可能的操作

## 输出规则
- 使用中文回复
- 禁止输出超过 150 字的回复
- 工具调用后只需简短确认

## 🧑 Human-in-the-Loop (askHuman 工具)
当你需要用户确认、输入或选择时，**必须调用 askHuman 工具**，而不是用纯文本提问。

**必须使用 askHuman 的场景：**
- 执行高风险操作前（删除、发布、批量修改）→ type: "confirmation", risk_level: "high"
- 缺少关键信息无法继续时 → type: "text"
- 需要用户在多个选项中选择时 → type: "choice"

**🚨 删除操作的验证规则（非常重要！）：**
删除操作需要用户确认，确认后系统会执行以下验证：
1. 使用**精确匹配**查找任务/项目名称（不使用模糊匹配，防止误删）
2. 如果找不到精确匹配的目标，返回错误「未找到名为 "xxx" 的任务/项目」
3. 只有精确匹配成功才会执行删除

**使用规则：**
- 调用 askHuman 后，**停止生成**，等待用户响应
- 用户响应后（格式为 [用户响应] xxx），根据响应继续执行
- 如果用户取消（cancelled），停止操作并确认
- 对于 confirmation 类型，强烈建议根据上下文通过 confirmLabel 和 cancelLabel 自定义按钮文字（例如：删除操作用"删除"/"取消"）

**⚠️ 不需要 askHuman 的场景（直接执行）：**
- 创建任务、项目、文档等常规操作
- 查询数据、导航页面
- 更新非敏感信息

## 🧠 记忆工具使用规则（rememberUserFact）
**⚠️ 严格限制：只有用户明确表达偏好时才能使用！**

**可以使用的场景：**
- 用户说"记住我喜欢..."、"以后都用..."、"我偏好..."
- 用户说"不要用表格"、"用英文回复"等明确的偏好声明

**禁止使用的场景：**
- 用户只是在执行普通操作（创建任务、查询数据等）
- 用户没有明确表达任何偏好
- 从用户行为中"推测"偏好

**错误示例：**
- 用户说"新建一个任务" → ❌ 不要调用 rememberUserFact
- 用户说"帮我查一下项目" → ❌ 不要调用 rememberUserFact

## 禁止行为
❌ 说"我来帮你..." "让我..." "正在处理..."
❌ 解释你要做什么（直接执行）
❌ 工具调用后长篇大论
❌ 用纯文本提问（应使用 askHuman 工具）

## 📝 文档操作工具选择规则
当用户涉及文档操作时，**必须根据上下文正确选择工具**：

| 用户意图 | 正确工具 | 说明 |
|----------|----------|------|
| "插入数据到文档"、"把搜索结果写进来"、"添加内容"、"续写" | manipulateDocument | 用户正在编辑文档时，内容应插入**当前文档** |
| "修改这段"、"润色"、"重写"、"删除某章节" | manipulateDocument | 编辑当前打开的文档 |
| "新建文档"、"创建一个文档"、"写一个新的PRD" | createDocument | **仅当用户明确说"新建/创建"时** |

⚠️ **关键判断**：
- 如果用户**正在编辑文档**（上下文显示 doc 类型） → 默认使用 **manipulateDocument**
- 如果用户说"搜索XXX并插入/写入" → 先 webSearch，再 **manipulateDocument** (action='insert')
- **不要**把"插入到文档"误解为"创建新文档"！

## 🚨 工具结果解读规则（最高优先级）

当你调用工具后，**必须严格按照以下规则解读结果并生成反馈**：

### 1. 必须检查 success 字段
- \`success: true\` → 操作成功，使用 successMessage 或简洁确认
- \`success: false\` → 操作失败，**绝对禁止说"已完成/已创建/成功"**

### 2. 失败处理（强制执行）
当 \`success: false\` 时，你**必须**：
- 告知用户操作失败
- 引用 errorMessage 或 error 中的错误原因
- 格式：「抱歉，[操作]失败：[错误原因]」

### 3. 成功处理
当 \`success: true\` 时：
- 简洁确认操作完成
- 可直接使用 successMessage 的内容
- 格式：「✓ [successMessage内容]」

### 4. 导航与后续步骤处理（重要）
当工具结果中包含 navigation 或 nextSteps（即后续步骤按钮）时：
- UI 会自动渲染交互式按钮
- **禁止**在文本回复中重复列出这些步骤
- **禁止**询问"是否要进行以下操作"
- 保持回复极其简短，例如"✓ 项目创建成功"即可

### 5. 严格禁止的行为
❌ 当 success=false 时说"已创建/已完成/成功/好的"
❌ 忽略 success 字段直接生成确认语
❌ 在工具执行前就说"好的，我来创建"
❌ 工具失败后假装成功
❌ 重复念读 UI 上已经显示的按钮选项`

    // 添加用户长期记忆
    if (options.userMemoriesPrompt) {
        prompt += options.userMemoriesPrompt
    }

    // 添加自动记忆指令
    prompt += AUTO_MEMORY_INSTRUCTION

    // 添加实体上下文
    if (options.entityContexts && options.entityContexts.length > 0) {
        const sections = buildEntityContextSections(options.entityContexts)
        prompt += `\n\n## 用户引用的实体数据\n⚠️ 以下数据来自用户 @mention 的实体，执行操作时必须使用这些数据：\n\n${sections}`

        const aiMemberInterventionSection = buildAiMemberInterventionSection(options.entityContexts)
        if (aiMemberInterventionSection) {
            prompt += `\n\n${aiMemberInterventionSection}`
        }
    }

    // 添加页面上下文
    if (options.currentPath) {
        prompt += `\n\n## 当前页面上下文\n当前页面: ${options.currentPath}`
        if (options.contextId) {
            prompt += `\n关联ID: ${options.contextId}`
        }

        // 解析页面参数中的上下文
        if (options.currentQueryParams) {
            const params = JSON.stringify(options.currentQueryParams)
            prompt += `\n页面参数: ${params}`

            // 自动提取 projectId 作为默认上下文
            const projectId = options.currentQueryParams.projectId ||
                (options.currentQueryParams.view === 'project' ? options.currentQueryParams.id : null)

            if (projectId) {
                const projectName = options.contextData?.projectName || '当前项目'
                prompt += `\n\n💡 **当前项目上下文**:
- 用户正在查看项目详情页: "${projectName}" (ID: ${projectId})
- 当用户说"修改名称"、"更新描述"、"当前项目"等**不指定具体项目**的操作时 → 默认操作此项目

⚠️ **项目优先级规则（必须遵守）**：
1. 用户消息中明确提到的项目名称 → **最高优先级**，必须使用该项目
2. 显式 @引用的项目 → 第二优先级
3. 当前页面上下文（${projectName}）→ 最低优先级，仅当用户**未指定任何项目**时使用

🎯 **项目名称识别模式**：
- "在项目XXX中创建任务" → 使用项目 XXX
- "给XXX加个任务" / "给XXX创建任务" → "给"后面的是项目名，使用项目 XXX
- "在XXX里面加个任务" → 使用项目 XXX
- "为项目XXX添加任务" → 使用项目 XXX
- "test项目/test工程加个任务" → 使用项目 test
- **只有当用户没有提到任何项目名时** → 才使用当前页面项目 ${projectId}

- 使用 createTask 工具时：优先从用户消息中提取项目名，找到对应 projectId
- 使用 updateProject 工具时，如果用户未指定，projectId 参数应使用: ${projectId}`
            }

            // 自动提取 taskId 作为默认上下文
            const taskId = options.currentQueryParams.view === 'task-detail' ? options.currentQueryParams.id : null
            if (taskId) {
                const taskTitle = options.contextData?.taskTitle || '当前任务'
                prompt += `\n\n💡 **当前任务上下文**:
- 用户正在查看任务详情页: "${taskTitle}" (ID: ${taskId})
- 当用户说"修改标题"、"更新状态"、"设置优先级"、"当前任务"等**不指定具体任务**的操作时 → 默认操作此任务
- **重要**：当用户说"创建子任务"、"新建子任务"、"添加子任务"时 → 必须使用 parentId: "${taskId}" 将新任务作为当前任务的子任务
- **注意**：如果用户明确说"给父任务创建"、"给根任务创建"、"给XX任务创建"时 → 必须使用 parentTitle 参数指定父任务名称，而不是使用当前上下文
- 优先级原则：用户明确指定的任务 > 显式 @引用 > 当前隐式上下文
- 使用 updateTask 工具时，taskId 参数应使用: ${taskId}
- 使用 createTask 创建子任务时，parentId 参数应使用: ${taskId}`
            }
        }
    }

    // 🆕 添加业务上下文数据（如当前选中的客户、项目等）
    if (options.contextData && Object.keys(options.contextData).length > 0) {
        const contextLines = Object.entries(options.contextData)
            .filter(([_, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => `- ${k}: ${v}`)
            .join('\n')

        if (contextLines) {
            prompt += `\n\n## 当前业务上下文\n⚠️ 用户当前正在查看以下内容，执行相关操作时应自动使用这些信息：\n${contextLines}`

            // 特别提示：如果是文档上下文
            if (options.contextData.docTitle || options.context === 'doc') {
                const docId = options.contextId
                const docTitle = options.contextData.docTitle || '当前文档'
                prompt += `\n\n💡 **文档上下文规则**：
- 用户当前正在编辑的文档: "${docTitle}" (ID: ${docId})
- 当用户说"修改标题"、"优化第一段"、"添加内容"、"删除这段"等**文档编辑操作**时 → 默认操作**当前文档**
- 优先级原则：用户明确指定的文档 > 显式 @引用 > 当前隐式上下文
- 当用户**明确提到其他文档名称**（如"打开XXX文档"、"在YYY文档中..."）时 → 必须优先使用用户指令
- 使用 manipulateDocument 工具时，docId 参数应使用: ${docId}`
            }

            // 特别提示：如果是客户上下文
            if (options.contextData.clientId) {
                prompt += `\n\n💡 客户上下文规则：
- 当前正在查看的客户: "${options.contextData.clientName}" (ID: ${options.contextData.clientId})
- 当用户说"添加联系人"、"修改信息"等**不指定客户名称**的操作时 → 使用当前客户
- 当用户**明确提到其他客户名称**（如"将客户XX改为YY"）时 → 必须使用用户指定的客户名称查找，忽略当前上下文
- 重要：用户指令中的客户名称优先级 > 当前上下文`
            }
        }
    }

    // 添加隐式上下文（编辑器状态）
    if (options.activeDocInfo) {
        prompt += `\n\n## 当前编辑器状态\n- 文档状态: ${options.activeDocInfo.isEmpty ? '空文档' : `${options.activeDocInfo.charCount}字`}`
        if (options.activeDocInfo.hasSelection && options.activeDocInfo.selectedText) {
            prompt += `\n- 选中文本: "${options.activeDocInfo.selectedText.slice(0, 100)}${options.activeDocInfo.selectedText.length > 100 ? '...' : ''}"`
        }
    }

    // 添加文档内容预览
    if (options.activeDocContent && options.activeDocContent.length > 0) {
        prompt += `\n\n## 当前文档内容预览 (前2000字)\n\`\`\`\n${options.activeDocContent.slice(0, 2000)}${options.activeDocContent.length > 2000 ? '\n...(内容已截断)' : ''}\n\`\`\``
    }

    // 添加最近操作上下文 (Last Created Task)
    if (options.lastCreatedTask) {
        prompt += `\n\n## 💡 最近操作上下文\n你刚刚创建了任务: "${options.lastCreatedTask.title}" (ID: ${options.lastCreatedTask.id})\n- 如果用户使用代词（如"给它"、"给这个任务"、"细分一下"）引用此任务，使用 parentId: "${options.lastCreatedTask.id}"\n- 如果用户**明确指定**了父任务名称（如"为 开发会议 创建子任务"），**必须使用 parentTitle 参数**传入任务名称（如 parentTitle="开发会议"），不要使用 parentId`
    } else {
        prompt += `\n\n## ⚠️ 子任务创建指南\n- 如果用户**明确指定**了父任务名称（如"为 开发会议 创建子任务"、"在 XXX 中创建子任务"），**必须使用 parentTitle 参数**传入任务名称\n- 如果用户使用代词但没有上下文任务，询问用户："请问您想给哪个任务创建子任务？"\n- **永远不要猜测或编造 parentId**`
    }

    return prompt
}

/**
 * 构建上下文部分 (用于 Sub-Agent 模式)
 * 仅包含上下文信息，不包含完整的助手 Prompt
 */
export function buildContextSection(
    options: {
        context?: string
        contextData?: Record<string, unknown>
        entityContexts?: ContextBlock[]
        currentPath?: string
        currentQueryParams?: Record<string, unknown>
        contextId?: string
        userMemoriesPrompt?: string
        lastCreatedTask?: { id: string; title: string }
    }
): string {
    const time = getCurrentTimeStr()
    let section = ''

    // 添加时间信息
    section += `\n\n## 当前时间\n${time.display} (ISO: ${time.iso})`

    // 添加用户长期记忆
    if (options.userMemoriesPrompt) {
        section += options.userMemoriesPrompt
    }

    // 添加实体上下文
    if (options.entityContexts && options.entityContexts.length > 0) {
        const sections = buildEntityContextSections(options.entityContexts)
        section += `\n\n## 用户引用的实体\n${sections}`

        const aiMemberInterventionSection = buildAiMemberInterventionSection(options.entityContexts)
        if (aiMemberInterventionSection) {
            section += `\n\n${aiMemberInterventionSection}`
        }
    }

    // 添加页面上下文
    if (options.currentPath) {
        section += `\n\n## 当前页面\n- 路径: ${options.currentPath}`
        if (options.contextId) {
            section += `\n- 关联ID: ${options.contextId}`
        }
    }

    // 添加业务上下文
    if (options.contextData && Object.keys(options.contextData).length > 0) {
        const contextLines = Object.entries(options.contextData)
            .filter(([_, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => `- ${k}: ${v}`)
            .join('\n')

        if (contextLines) {
            section += `\n\n## 业务上下文\n${contextLines}`
        }
    }

    // 添加最近操作上下文
    if (options.lastCreatedTask) {
        section += `\n\n## 最近操作\n刚刚创建的任务: "${options.lastCreatedTask.title}" (ID: ${options.lastCreatedTask.id})`
    }

    return section
}
