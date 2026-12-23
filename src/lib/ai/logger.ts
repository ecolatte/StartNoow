import pino from 'pino'

/**
 * AI Core Logger
 * 使用 Pino 进行结构化日志记录
 */

const logger = pino({
    level: process.env.LOG_LEVEL || 'info',
    transport: process.env.NODE_ENV === 'development' ? {
        target: 'pino-pretty',
        options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
        },
    } : undefined,
    base: {
        env: process.env.NODE_ENV,
    },
})

export type AiComponent = 'router' | 'planner' | 'executor' | 'memory' | 'rag'

export interface AiLogContext {
    component: AiComponent
    operation: string
    traceId?: string
    userId?: string
    workspaceId?: string
    duration?: number
    [key: string]: unknown
}

/**
 * 记录普通信息
 */
export function logInfo(message: string, context: AiLogContext) {
    logger.info(context, message)
}

/**
 * 记录错误信息
 */
export function logError(message: string, context: AiLogContext, error?: unknown) {
    // 如果错误是 Error 对象，序列化它
    const err = error instanceof Error ? {
        message: error.message,
        stack: error.stack,
        name: error.name
    } : error

    logger.error({ ...context, error: err }, message)
}

/**
 * 记录调试信息
 */
export function logDebug(message: string, context: AiLogContext) {
    logger.debug(context, message)
}

/**
 * 记录警告信息
 */
export function logWarn(message: string, context: AiLogContext) {
    logger.warn(context, message)
}

export { logger }
