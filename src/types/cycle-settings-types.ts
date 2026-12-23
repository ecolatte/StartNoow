// ============================================
// 分层解锁配置 - 常量和类型定义
// 从 cycle-settings.ts 分离出来以兼容 "use server" 限制
// ============================================

/** 
 * Level 1: 基础功能 (IRS 显示、任务负载估算)
 * 条件: 1 周 + 10 个已完成任务
 */
export const LEVEL1_REQUIREMENTS = {
    weeks: 1,
    tasks: 10,
}

/**
 * Level 2: 进阶功能 (动态基线、Cooldown 建议)
 * 条件: 4 周 + 25 个已完成任务
 */
export const LEVEL2_REQUIREMENTS = {
    weeks: 4,
    tasks: 25,
}

/**
 * Level 3: 完整功能 (漂移检测、AI 周期规划)
 * 条件: 8 周 + 50 个已完成任务
 */
export const LEVEL3_REQUIREMENTS = {
    weeks: 8,
    tasks: 50,
}

/**
 * 解锁等级类型
 */
export type UnlockLevel = 0 | 1 | 2 | 3

/**
 * 解锁等级详情
 */
export interface UnlockLevelInfo {
    level: UnlockLevel
    name: string
    description: string
    features: string[]
}

export const UNLOCK_LEVEL_INFO: Record<UnlockLevel, UnlockLevelInfo> = {
    0: {
        level: 0,
        name: '预训练中',
        description: '继续使用以完成个人 IRS 基线校准',
        features: [],
    },
    1: {
        level: 1,
        name: '基础',
        description: 'IRS 负载评估已就绪',
        features: ['IRS 压力值显示', '任务负载估算', '基础周计划视图'],
    },
    2: {
        level: 2,
        name: '进阶',
        description: '动态基线已校准',
        features: ['动态基线计算', 'Cooldown 冷却期建议', '周期 IRS 趋势分析'],
    },
    3: {
        level: 3,
        name: '完整',
        description: 'AI 节奏分析完全就绪',
        features: ['权重漂移检测', 'AI 周期规划', '智能任务重排', '工作健康报告'],
    },
}

/**
 * 解锁状态接口
 */
export interface UnlockStatus {
    // 当前解锁等级 (0-3)
    level: UnlockLevel
    // 用户注册时间
    joinedAt: string
    // 使用周数
    weeksUsed: number
    // 已完成的任务数量
    completedTaskCount: number
    // 下一级解锁进度 (0-100)
    progressToNextLevel: number
    // 下一级需求
    nextLevelRequirements?: {
        weeks: number
        tasks: number
    }
    // 是否刚刚解锁了新等级 (用于显示提示卡片)
    justUnlocked: boolean
    // 提示卡片是否已被关闭
    unlockCardDismissed: boolean
}

/**
 * IRS 周期设置接口
 */
export interface CycleSettings {
    // 周期系统始终开启，保留该字段以兼容既有调用
    enabled: boolean
    // 自动调整周计划中的任务 (默认关闭)
    autoAdjustTasks: boolean
    // 解锁状态
    unlockStatus: UnlockStatus
}

/**
 * 默认 IRS 周期设置
 */
export const DEFAULT_CYCLE_SETTINGS: CycleSettings = {
    enabled: true,
    autoAdjustTasks: false,
    unlockStatus: {
        level: 0,
        joinedAt: new Date().toISOString(),
        weeksUsed: 0,
        completedTaskCount: 0,
        progressToNextLevel: 0,
        nextLevelRequirements: LEVEL1_REQUIREMENTS,
        justUnlocked: false,
        unlockCardDismissed: false,
    }
}
