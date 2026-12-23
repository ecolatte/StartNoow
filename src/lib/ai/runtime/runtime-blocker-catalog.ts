type RuntimeBlockerSeverity = 'INFO' | 'WARN' | 'ERROR'

export interface RuntimeBlockerDetails {
    code: string
    title: string
    description: string
    recommendedAction: string
    severity: RuntimeBlockerSeverity
}

type RuntimeBlockerDefinition = Omit<RuntimeBlockerDetails, 'code'>

const RUNTIME_BLOCKER_DEFINITIONS: Record<string, RuntimeBlockerDefinition> = {
    MISSING_LOCAL_REPOSITORY: {
        title: '缺少本地仓库',
        description: '当前任务需要的本地仓库目录不存在，或已被移动到其他位置。',
        recommendedAction: '确认仓库仍保存在绑定路径，并重新执行本地仓库接入或目录授权。',
        severity: 'ERROR',
    },
    MISSING_REPO_ACCESS: {
        title: '缺少仓库访问权限',
        description: '运行时无法访问绑定仓库目录，通常是本地目录授权未完成或已失效。',
        recommendedAction: '重新授权仓库目录访问权限，然后重新 pickup 并重试执行。',
        severity: 'ERROR',
    },
    EXECUTION_REPOSITORY_PREPARE_FAILED: {
        title: '仓库准备失败',
        description: '执行前的仓库准备步骤未完成，例如 checkout、同步或工作区初始化失败。',
        recommendedAction: '先在本地确认仓库状态可用，再重新启动本次执行。',
        severity: 'ERROR',
    },
    MISSING_GIT_CREDENTIAL: {
        title: '缺少 Git 凭证',
        description: '当前机器没有可用的 Git 认证凭证，无法访问需要认证的远端仓库。',
        recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
        severity: 'ERROR',
    },
    MISSING_GIT_IDENTITY: {
        title: '缺少 Git 身份',
        description: '本地尚未配置提交身份，运行时无法安全地创建提交或本地分支交付。',
        recommendedAction: '配置 Git `user.name` 与 `user.email`，然后重新执行。',
        severity: 'ERROR',
    },
    GIT_REMOTE_AUTH_FAILED: {
        title: '远端 Git 认证失败',
        description: '运行时访问远端 Git 时认证失败，通常是凭证失效或权限不足。',
        recommendedAction: '更新 Git 认证凭证并确认远端权限后重试。',
        severity: 'ERROR',
    },
    MISSING_REGISTRY_CREDENTIAL: {
        title: '缺少制品仓库凭证',
        description: '安装依赖或拉取私有制品所需的 registry 凭证未准备好。',
        recommendedAction: '补齐对应的 npm / Maven / PyPI / Cargo 等 registry 凭证后重试。',
        severity: 'ERROR',
    },
    REGISTRY_AUTH_FAILED: {
        title: '制品仓库认证失败',
        description: '访问私有依赖仓库时认证失败，当前凭证不可用或权限不足。',
        recommendedAction: '检查 registry token 或账号权限，并在本地验证依赖拉取可用后重试。',
        severity: 'ERROR',
    },
    POLICY_BLOCKED_COMMAND: {
        title: '权限方案禁止该命令',
        description: '当前权限方案不允许执行本次所需命令，运行时已按策略阻止。',
        recommendedAction: '改用更宽松的权限方案，或调整执行策略后重新启动任务。',
        severity: 'WARN',
    },
    COMMAND_NOT_ALLOWED: {
        title: '命令未被允许运行',
        description: '执行器请求的命令不在当前允许运行的命令 profile 内。',
        recommendedAction: '检查任务所需命令是否应被纳入允许范围，再重新执行。',
        severity: 'WARN',
    },
    POLICY_BLOCKED_NETWORK: {
        title: '权限方案禁止网络访问',
        description: '当前权限方案不允许访问所需网络目标，运行时已阻止继续执行。',
        recommendedAction: '补充允许的网络 profile，或切换到支持该访问范围的权限方案。',
        severity: 'WARN',
    },
    NETWORK_PROXY_MISSING: {
        title: '缺少网络代理配置',
        description: '当前环境访问目标网络需要代理或额外网络配置，但尚未准备好。',
        recommendedAction: '补齐本地代理或网络设置，并验证连接可用后重试。',
        severity: 'ERROR',
    },
    NETWORK_CONNECTIVITY_FAILED: {
        title: '网络连接失败',
        description: '执行过程中访问外部网络失败，可能是 DNS、TLS 或本地网络状态异常。',
        recommendedAction: '先排查本地网络连通性，再重新执行当前任务。',
        severity: 'ERROR',
    },
    POLICY_BLOCKED_SECRET: {
        title: '权限方案禁止访问凭证',
        description: '当前任务尝试访问未被授权的 secret scope，运行时已阻止。',
        recommendedAction: '为任务补充所需 secret scope，或调整权限方案后重试。',
        severity: 'WARN',
    },
    SECRET_NOT_MOUNTED: {
        title: '所需凭证未挂载',
        description: '任务所需的密钥或凭证没有成功挂载到当前执行环境。',
        recommendedAction: '检查项目绑定的 secret 是否已准备好，再重新执行。',
        severity: 'ERROR',
    },
    POLICY_BLOCKED_PATH: {
        title: '权限方案禁止访问路径',
        description: '当前执行试图访问超出允许范围的本地路径，已被策略拦截。',
        recommendedAction: '将操作限制在绑定仓库范围内，或调整路径访问策略后重试。',
        severity: 'WARN',
    },
    POLICY_BLOCKED_DELIVERY: {
        title: '权限方案禁止当前交付方式',
        description: '当前权限方案不允许使用本次任务尝试采用的交付方式。',
        recommendedAction: '改用允许的 patch / 本地分支交付方式，或调整权限方案。',
        severity: 'WARN',
    },
    TOOLCHAIN_NOT_AVAILABLE: {
        title: '本地工具链不可用',
        description: '执行任务所需的本地工具链或命令当前不可用。',
        recommendedAction: '安装或修复所需工具链，并先在本地手动验证后重试。',
        severity: 'ERROR',
    },
    TOOLCHAIN_LICENSE_MISSING: {
        title: '本地工具许可未接受',
        description: '执行依赖的开发工具需要先完成 license 接受或初次初始化。',
        recommendedAction: '先在本地完成工具许可确认，再重新执行任务。',
        severity: 'ERROR',
    },
    TOOLCHAIN_SERVICE_OFFLINE: {
        title: '本地工具服务未启动',
        description: '任务所需的本地服务当前未运行，例如 Docker、模拟器或相关后台服务。',
        recommendedAction: '启动所需本地服务，并确认运行正常后重试。',
        severity: 'ERROR',
    },
    MISSING_SYSTEM_PERMISSION: {
        title: '缺少系统权限',
        description: '当前执行依赖的系统级权限尚未授予，例如目录访问、开发者工具许可等。',
        recommendedAction: '补齐本地系统权限后重新执行当前任务。',
        severity: 'ERROR',
    },
    MISSING_LOCAL_SERVICE: {
        title: '缺少本地依赖服务',
        description: '当前任务需要的本地依赖服务未运行或尚未准备好。',
        recommendedAction: '启动相关本地服务，确认健康检查通过后重试。',
        severity: 'ERROR',
    },
    LOCAL_EXECUTION_NOT_READY: {
        title: '本地执行目录未就绪',
        description: '当前任务解析到的本地执行目录不存在，或暂时无法访问，因此无法继续执行。',
        recommendedAction: '检查本地项目映射、仓库路径提示和目录权限，确认目录可用后重新 pickup 当前任务。',
        severity: 'ERROR',
    },
    RUNTIME_INTERACTIVE_CONFIRMATION_REQUIRED: {
        title: '运行时进入交互确认',
        description: '底层执行器进入需要人工确认的交互状态，平台已将其转为结构化阻塞。',
        recommendedAction: '先在本地补齐环境或调整权限方案，避免运行时再次进入交互确认。',
        severity: 'WARN',
    },
    RUNTIME_PERMISSION_ESCALATION_REQUIRED: {
        title: '运行时请求更高权限',
        description: '底层执行器请求超出当前能力集合的额外权限，平台已停止本次执行。',
        recommendedAction: '评估是否需要更高权限方案，再决定是否重试当前任务。',
        severity: 'WARN',
    },
    LEASE_RECLAIMED: {
        title: '领取租约已被回收',
        description: '当前 attempt 的 pickup lease 已失效或被系统回收，需要重新领取或重发执行。',
        recommendedAction: '重新领取当前任务；若本地仍有旧会话，请先确认其已停止。',
        severity: 'WARN',
    },
    LEASE_EXPIRED: {
        title: '领取租约已过期',
        description: '当前执行租约已经过期，后续写入不会再被接受。',
        recommendedAction: '重新 pickup 当前任务或等待系统下发新的 attempt。',
        severity: 'WARN',
    },
    BUNDLE_SEQUENCE_CONFLICT: {
        title: '执行包版本冲突',
        description: '本地持有的 run bundle 已不是当前有效版本，需要重新获取最新 bundle。',
        recommendedAction: '重新获取最新 run bundle 后再继续执行。',
        severity: 'WARN',
    },
    EXECUTION_RUNTIME_START_FAILED: {
        title: '执行器启动失败',
        description: 'Runtime host 或本地执行器启动失败，当前任务无法进入执行阶段。',
        recommendedAction: '先排查本地执行器和环境状态，再重新启动任务。',
        severity: 'ERROR',
    },
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function buildFallbackBlockerDefinition(code: string): RuntimeBlockerDefinition {
    if (code.startsWith('POLICY_BLOCKED_')) {
        return {
            title: '权限方案阻止了当前执行',
            description: '当前执行触发了权限方案的限制，因此被系统阻止继续运行。',
            recommendedAction: '检查当前权限方案是否过于保守，并在必要时切换后重试。',
            severity: 'WARN',
        }
    }

    if (code.startsWith('MISSING_')) {
        return {
            title: '执行前置条件缺失',
            description: '当前执行依赖的环境、凭证或本地资源尚未准备好。',
            recommendedAction: '先补齐缺失项，再重新启动当前任务。',
            severity: 'ERROR',
        }
    }

    if (code.startsWith('EXECUTION_')) {
        return {
            title: '执行过程失败',
            description: '运行时在执行过程中遇到错误，导致当前任务无法继续。',
            recommendedAction: '查看最近执行反馈并修复环境或命令问题后重试。',
            severity: 'ERROR',
        }
    }

    return {
        title: '当前执行被阻塞',
        description: '当前任务遇到了结构化阻塞，需要处理后才能继续。',
        recommendedAction: '根据阻塞说明修复环境或调整配置后，再重新执行当前任务。',
        severity: 'WARN',
    }
}

function shouldUseFallbackBlockerDefinition(code: string): boolean {
    return (
        code.startsWith('POLICY_BLOCKED_')
        || code.startsWith('MISSING_')
        || code.startsWith('EXECUTION_')
        || code.startsWith('TOOLCHAIN_')
        || code.startsWith('RUNTIME_')
        || code.startsWith('LEASE_')
        || code.startsWith('BUNDLE_')
        || code.startsWith('SECRET_')
        || code.endsWith('_FAILED')
        || code.endsWith('_CONFLICT')
        || code.endsWith('_EXPIRED')
        || code.endsWith('_OFFLINE')
        || code.endsWith('_NOT_READY')
        || code.endsWith('_AUTH_FAILED')
        || code === 'COMMAND_NOT_ALLOWED'
        || code === 'REGISTRY_AUTH_FAILED'
        || code === 'GIT_REMOTE_AUTH_FAILED'
    )
}

export function resolveRuntimeBlockerDetails(
    code?: string | null,
    options?: {
        message?: string | null
        requirementPayload?: unknown
    }
): RuntimeBlockerDetails | null {
    if (!code) {
        return null
    }

    const payload = asRecord(options?.requirementPayload)
    const definition = RUNTIME_BLOCKER_DEFINITIONS[code]
        ?? (shouldUseFallbackBlockerDefinition(code) ? buildFallbackBlockerDefinition(code) : null)

    if (!definition) {
        return null
    }

    return {
        code,
        title: asString(payload?.title) ?? definition.title,
        description: asString(options?.message) ?? asString(payload?.description) ?? definition.description,
        recommendedAction: asString(payload?.recommendedAction) ?? definition.recommendedAction,
        severity: (asString(payload?.severity) as RuntimeBlockerSeverity | null) ?? definition.severity,
    }
}

export function buildRuntimeBlockerRequirementPayload(
    code: string,
    message?: string | null
): Record<string, unknown> | null {
    const details = resolveRuntimeBlockerDetails(code, { message })

    if (!details) {
        return null
    }

    return {
        blockerCode: details.code,
        title: details.title,
        description: details.description,
        recommendedAction: details.recommendedAction,
        severity: details.severity,
    }
}
