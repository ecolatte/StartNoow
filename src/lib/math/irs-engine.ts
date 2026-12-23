/**
 * IRS/PRS 数学引擎 (Individual Rhythm Score / Performance Rhythm Score)
 * 
 * 核心概念：
 * - IRS (Input Rhythm Score): 输入压力值，衡量个人/团队在一个周期内承担的工作负载
 * - PRS (Performance Rhythm Score): 效能值，衡量个人/团队在一个周期内的产出效率
 * - Load_i: 单个任务的负载分数
 * 
 * 公式：
 * Load_i = α*C + β*R + γ*T - δ*Rec
 * 其中：
 * - C = Complexity (复杂度, 1-5)
 * - R = Risk (风险系数, 1-5)
 * - T = TimeCost (耗时系数, 1-5)
 * - Rec = RecurrentFactor (重复任务折减, 0 或 1)
 * - α, β, γ, δ = 权重系数
 * 
 * IRS = sigmoid(Σ Load_i / baseline) * 100
 */

// ============================================
// 类型定义
// ============================================

export interface IRSTaskFactors {
    complexity: number;    // 1-5
    risk: number;          // 1-5
    timeCost: number;      // 1-5
    isRecurrent: boolean;  // 是否重复任务
    estimate?: number;     // 预估工时（小时），可选
    priority?: string;     // v2: 任务优先级 (URGENT/HIGH/MEDIUM/LOW/NONE)
    dueDate?: Date | null; // v2: 截止日期
    projectId?: string | null; // v2: 所属项目 (用于计算上下文切换成本)
}

export interface IRSTask extends IRSTaskFactors {
    id: string;
    status: string;
    loadScore?: number;    // 缓存的负载分数
}

export interface CycleIRSInput {
    tasks: IRSTask[];
    baseline?: number;     // 基准线，默认使用历史平均
    referenceDate?: Date;  // 计算压力时使用的参考时间
    useTaskLoadScore?: boolean; // 是否使用任务上显式传入的 loadScore
}

export interface CycleIRSResult {
    rawScore: number;      // 原始累计负载
    normalizedScore: number; // 归一化后的 IRS (0-100)
    taskLoads: Map<string, number>; // 每个任务的负载
    riskLevel: 'low' | 'moderate' | 'high' | 'critical';
    contextSwitchCost: number;  // v2: 上下文切换成本
    deadlinePressure: number;   // v2: 整体截止日期压力
}

export interface HistoryIRSEntry {
    cycleId: string;
    cycleNumber: number;
    irsScore: number;
    irsRaw?: number;           // 原始累计负载
    prsScore?: number;
    date: Date;
    taskWeights?: TaskWeightVector[];  // 用于漂移检测
}

export interface TaskWeightVector {
    taskId: string;
    complexity: number;
    risk: number;
    timeCost: number;
    isRecurrent: boolean;
}

export interface CooldownCheckResult {
    needed: boolean;
    movingAverage: number;
    threshold: number;
    consecutiveHighCycles: number;
    recommendation?: string;
    driftDetected?: boolean;   // 权重漂移检测结果
    driftDirection?: 'increasing' | 'decreasing' | 'stable';
}

export interface DynamicBaselineResult {
    ema: number;               // 指数移动平均基线
    stdDev: number;            // 标准差
    smoothingFactor: number;   // EMA 平滑因子 α
}

export interface CooldownRecommendation {
    suggestedTasks: string[];  // 建议移除的任务 ID
    targetLoad: number;        // 目标负载
    currentLoad: number;       // 当前负载
    reduction: number;         // 需要减少的负载
}

// ============================================
// 配置常量
// ============================================

/** 负载计算权重 */
export const IRS_WEIGHTS = {
    alpha: 0.35,    // 复杂度权重
    beta: 0.25,     // 风险权重
    gamma: 0.30,    // 耗时权重
    delta: 0.20,    // 重复任务折减
    epsilon: 0.15,  // v2: 截止日期压力权重
} as const;

/** v2: 优先级乘数 */
export const PRIORITY_MULTIPLIERS: Record<string, number> = {
    URGENT: 1.3,
    HIGH: 1.15,
    MEDIUM: 1.0,
    LOW: 0.9,
    NONE: 0.85,
} as const;

/** v2: 上下文切换成本系数 (每多一个项目增加的负载) */
export const CONTEXT_SWITCH_FACTOR = 0.3;

/** 默认基准线 (5个中等任务的负载) */
export const DEFAULT_BASELINE = 15;

/** 移动平均窗口大小 */
export const MOVING_AVG_WINDOW = 4;

/** 过载阈值 (触发休息建议) */
export const OVERLOAD_THRESHOLD = 70;

/** 连续高负载周期数阈值 */
export const CONSECUTIVE_HIGH_THRESHOLD = 3;

/** 风险等级阈值 */
export const RISK_THRESHOLDS = {
    low: 40,
    moderate: 60,
    high: 80,
} as const;

// ============================================
// 核心计算函数
// ============================================

/**
 * v2: 计算截止日期压力因子
 * 任务距截止日期越近，压力越大
 * 
 * @param dueDate 截止日期
 * @returns 压力因子 (0-5)
 */
export function calculateDeadlinePressure(dueDate?: Date | null, referenceDate: Date = new Date()): number {
    if (!dueDate) return 0;

    const now = new Date(referenceDate);
    const due = new Date(dueDate);
    const daysRemaining = (due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

    if (daysRemaining < 0) {
        // 已逾期：最大压力
        return 5;
    }
    if (daysRemaining < 1) {
        // 今天到期
        return 4;
    }
    if (daysRemaining < 3) {
        // 3天内
        return 3;
    }
    if (daysRemaining < 7) {
        // 一周内
        return 2;
    }
    // 一周以上
    return Math.max(0, 1 - (daysRemaining - 7) / 21); // 28天后降为0
}

/**
 * v2: 获取优先级乘数
 */
export function getPriorityMultiplier(priority?: string): number {
    return PRIORITY_MULTIPLIERS[priority || 'NONE'] || 1.0;
}

/**
 * v2: 计算上下文切换成本
 * 周期内涉及的不同项目越多，切换成本越高
 * 
 * @param tasks 周期内的任务列表
 * @returns 上下文切换成本
 */
export function calculateContextSwitchCost(tasks: IRSTask[]): number {
    const uniqueProjects = new Set(
        tasks
            .filter(t => t.projectId && t.status !== 'ARCHIVED')
            .map(t => t.projectId)
    );
    // 1个项目 = 0成本，2个项目 = 0.3, 3个 = 0.6, ...
    return Math.max(0, (uniqueProjects.size - 1)) * CONTEXT_SWITCH_FACTOR;
}

/**
 * 计算单个任务的负载分数 (v2)
 * Load_i = (α*C + β*R + γ*T + ε*D - δ*Rec) * P
 * 
 * 升级点：
 * - 新增截止日期压力因子 D
 * - 新增优先级乘数 P
 * 
 * @param task 任务的 IRS 因子
 * @returns 负载分数 (范围约 0.5 - 7.0)
 */
export function calculateTaskLoad(
    task: IRSTaskFactors,
    options?: {
        referenceDate?: Date;
    }
): number {
    const { complexity, risk, timeCost, isRecurrent } = task;
    const { alpha, beta, gamma, delta, epsilon } = IRS_WEIGHTS;

    // 确保输入值在有效范围内
    const c = Math.max(1, Math.min(5, complexity));
    const r = Math.max(1, Math.min(5, risk));
    const t = Math.max(1, Math.min(5, timeCost));
    const rec = isRecurrent ? 1 : 0;

    // v2: 截止日期压力
    const deadlinePressure = calculateDeadlinePressure(task.dueDate, options?.referenceDate);

    // 基础负载计算 (v2: 加入截止日期压力)
    let load = alpha * c + beta * r + gamma * t + epsilon * deadlinePressure;

    // 重复任务折减
    if (rec) {
        load -= delta;
    }

    // 如果有预估工时，作为额外因子
    if (task.estimate && task.estimate > 0) {
        // 工时因子：每 2 小时增加 0.1 的负载
        const hoursFactor = Math.min(task.estimate / 20, 1); // 最多 20 小时 = 1.0
        load += hoursFactor * 0.5;
    }

    // v2: 优先级乘数
    const priorityMultiplier = getPriorityMultiplier(task.priority);
    load *= priorityMultiplier;

    return Math.max(0, load);
}

/**
 * Sigmoid 归一化函数
 * 将原始分数映射到 0-100 范围
 * 
 * @param x 原始分数与基准线的比值
 * @param k 曲线陡峭度 (默认 2)
 * @returns 归一化分数 (0-100)
 */
function sigmoid(x: number, k: number = 2): number {
    // 使用修改的 sigmoid: 100 * (1 / (1 + e^(-k*(x-1))))
    // 当 x = 1 (等于基准线)，输出约 50
    // 当 x > 1，输出向 100 趋近
    // 当 x < 1，输出向 0 趋近
    const exp = Math.exp(-k * (x - 1));
    return 100 * (1 / (1 + exp));
}

/**
 * 计算周期的 IRS 分数
 * 
 * @param input 周期任务和基准线
 * @returns IRS 计算结果
 */
export function calculateCycleIRS(input: CycleIRSInput): CycleIRSResult {
    const {
        tasks,
        baseline = DEFAULT_BASELINE,
        referenceDate = new Date(),
        useTaskLoadScore = false,
    } = input;
    const taskLoads = new Map<string, number>();

    // 计算每个任务的负载
    let rawScore = 0;
    let totalDeadlinePressure = 0;
    let activeTaskCount = 0;
    for (const task of tasks) {
        // 跳过已归档的任务（不计入当前负载）
        if (task.status === 'ARCHIVED') continue;

        const load = useTaskLoadScore && typeof task.loadScore === 'number'
            ? Math.max(0, task.loadScore)
            : calculateTaskLoad(task, { referenceDate });
        taskLoads.set(task.id, load);
        rawScore += load;
        totalDeadlinePressure += calculateDeadlinePressure(task.dueDate, referenceDate);
        activeTaskCount++;
    }

    // v2: 加入上下文切换成本
    const contextSwitchCost = calculateContextSwitchCost(tasks);
    rawScore += contextSwitchCost;

    if (activeTaskCount === 0) {
        return {
            rawScore: 0,
            normalizedScore: 0,
            taskLoads,
            riskLevel: 'low',
            contextSwitchCost: 0,
            deadlinePressure: 0,
        };
    }

    // 使用 sigmoid 归一化
    const ratio = rawScore / baseline;
    const normalizedScore = sigmoid(ratio);

    // 确定风险等级
    let riskLevel: CycleIRSResult['riskLevel'];
    if (normalizedScore < RISK_THRESHOLDS.low) {
        riskLevel = 'low';
    } else if (normalizedScore < RISK_THRESHOLDS.moderate) {
        riskLevel = 'moderate';
    } else if (normalizedScore < RISK_THRESHOLDS.high) {
        riskLevel = 'high';
    } else {
        riskLevel = 'critical';
    }

    return {
        rawScore,
        normalizedScore: Math.round(normalizedScore * 10) / 10,
        taskLoads,
        riskLevel,
        contextSwitchCost: Math.round(contextSwitchCost * 100) / 100,
        deadlinePressure: Math.round(totalDeadlinePressure * 10) / 10,
    };
}

/**
 * 计算周期的 PRS 分数 (效能值)
 * PRS = 已完成任务负载 / 总任务负载 * 100
 * 
 * @param tasks 周期内的所有任务
 * @returns PRS 分数 (0-100)
 */
export function calculateCyclePRS(
    tasks: IRSTask[],
    options?: {
        referenceDate?: Date;
        useTaskLoadScore?: boolean;
    }
): number {
    const referenceDate = options?.referenceDate ?? new Date();
    const useTaskLoadScore = options?.useTaskLoadScore ?? false;
    let totalLoad = 0;
    let completedLoad = 0;

    for (const task of tasks) {
        const load = useTaskLoadScore && typeof task.loadScore === 'number'
            ? Math.max(0, task.loadScore)
            : calculateTaskLoad(task, { referenceDate });
        totalLoad += load;

        // DONE 和 ARCHIVED 状态视为完成
        if (task.status === 'DONE' || task.status === 'ARCHIVED') {
            completedLoad += load;
        }
    }

    if (totalLoad === 0) return 0;

    return Math.round((completedLoad / totalLoad) * 1000) / 10; // 保留一位小数，范围 0-100
}

/**
 * 检查是否需要冷却期（休息）
 * 当移动平均 IRS 超过阈值时，建议用户减少工作负载
 * 
 * @param historyIRS 历史 IRS 记录（按时间倒序）
 * @returns 冷却检查结果
 */
export function checkCooldownNeeded(historyIRS: HistoryIRSEntry[]): CooldownCheckResult {
    if (historyIRS.length === 0) {
        return {
            needed: false,
            movingAverage: 0,
            threshold: OVERLOAD_THRESHOLD,
            consecutiveHighCycles: 0,
        };
    }

    // 取最近 N 个周期计算移动平均
    const recentCycles = historyIRS.slice(0, MOVING_AVG_WINDOW);
    const movingAverage = recentCycles.reduce((sum, entry) => sum + entry.irsScore, 0) / recentCycles.length;

    // 计算连续高负载周期数
    let consecutiveHighCycles = 0;
    for (const entry of historyIRS) {
        if (entry.irsScore >= OVERLOAD_THRESHOLD) {
            consecutiveHighCycles++;
        } else {
            break;
        }
    }

    const needed = movingAverage >= OVERLOAD_THRESHOLD || consecutiveHighCycles >= CONSECUTIVE_HIGH_THRESHOLD;

    let recommendation: string | undefined;
    if (needed) {
        if (consecutiveHighCycles >= CONSECUTIVE_HIGH_THRESHOLD) {
            recommendation = `已连续 ${consecutiveHighCycles} 个周期处于高负载状态，强烈建议减少下周期任务量或安排休息。`;
        } else {
            recommendation = `近 ${recentCycles.length} 个周期平均负载为 ${Math.round(movingAverage)}%，建议适当减少工作量。`;
        }
    }

    return {
        needed,
        movingAverage: Math.round(movingAverage * 10) / 10,
        threshold: OVERLOAD_THRESHOLD,
        consecutiveHighCycles,
        recommendation,
    };
}

// ============================================
// 辅助函数
// ============================================

/**
 * 根据 IRS 分数获取风险级别的颜色
 */
export function getIRSRiskColor(score: number): string {
    if (score < RISK_THRESHOLDS.low) return 'text-green-500';
    if (score < RISK_THRESHOLDS.moderate) return 'text-yellow-500';
    if (score < RISK_THRESHOLDS.high) return 'text-orange-500';
    return 'text-red-500';
}

/**
 * 根据 IRS 分数获取进度条颜色
 */
export function getIRSProgressColor(score: number): string {
    if (score < RISK_THRESHOLDS.low) return 'bg-green-500';
    if (score < RISK_THRESHOLDS.moderate) return 'bg-yellow-500';
    if (score < RISK_THRESHOLDS.high) return 'bg-orange-500';
    return 'bg-red-500';
}

/**
 * 格式化 IRS 分数显示
 */
export function formatIRSScore(score: number): string {
    return `${Math.round(score)}%`;
}

/**
 * 获取 IRS 风险等级的中文描述
 */
export function getIRSRiskLabel(level: CycleIRSResult['riskLevel']): string {
    const labels: Record<CycleIRSResult['riskLevel'], string> = {
        low: '低压',
        moderate: '适中',
        high: '较高',
        critical: '过载',
    };
    return labels[level];
}

/**
 * 根据复杂度/风险/时间成本值获取描述
 */
export function getFactorLabel(value: number, type: 'complexity' | 'risk' | 'timeCost'): string {
    const labels: Record<string, Record<number, string>> = {
        complexity: {
            1: '简单',
            2: '较简单',
            3: '中等',
            4: '较复杂',
            5: '复杂',
        },
        risk: {
            1: '极低',
            2: '低',
            3: '中等',
            4: '高',
            5: '极高',
        },
        timeCost: {
            1: '很快',
            2: '较快',
            3: '适中',
            4: '耗时',
            5: '很耗时',
        },
    };

    return labels[type][Math.round(value)] || '未知';
}

/**
 * 估算任务的 IRS 因子（供 AI 使用）
 * 基于任务描述和标题的关键词分析
 * 
 * @param title 任务标题
 * @param description 任务描述
 * @returns 估算的 IRS 因子
 */
export function estimateTaskFactors(title: string, description?: string): Partial<IRSTaskFactors> {
    const text = `${title} ${description || ''}`.toLowerCase();

    // 复杂度关键词分析
    let complexity = 3; // 默认中等
    if (/重构|架构|设计|系统|集成|优化|迁移/.test(text)) {
        complexity = 4;
    } else if (/核心|关键|复杂|困难|挑战/.test(text)) {
        complexity = 5;
    } else if (/简单|快速|小改|调整|修复/.test(text)) {
        complexity = 2;
    } else if (/测试|文档|更新|配置/.test(text)) {
        complexity = 2;
    }

    // 风险关键词分析
    let risk = 2; // 默认较低
    if (/生产|线上|紧急|安全|支付|核心/.test(text)) {
        risk = 4;
    } else if (/重要|关键|影响/.test(text)) {
        risk = 3;
    } else if (/数据库|迁移|删除|清理/.test(text)) {
        risk = 4;
    }

    // 时间成本关键词分析
    let timeCost = 3; // 默认中等
    if (/大量|全面|完整|所有/.test(text)) {
        timeCost = 4;
    } else if (/快速|简单|小|临时/.test(text)) {
        timeCost = 2;
    } else if (/研究|调研|学习|探索/.test(text)) {
        timeCost = 4;
    }

    // 检测重复任务
    const isRecurrent = /每周|每日|每月|定期|周期|维护|常规|日常/.test(text);

    return {
        complexity,
        risk,
        timeCost,
        isRecurrent,
    };
}

/**
 * 计算周期建议的任务负载上限
 * 基于历史表现和当前状态
 * 
 * @param historyIRS 历史 IRS 记录
 * @param targetPRS 目标 PRS（默认 80%）
 * @returns 建议的最大 IRS 分数
 */
export function calculateRecommendedLoadCap(
    historyIRS: HistoryIRSEntry[],
    targetPRS: number = 80
): number {
    if (historyIRS.length === 0) {
        return 60; // 默认建议 60
    }

    // 分析历史数据：找到达成目标 PRS 时的 IRS 分布
    const goodCycles = historyIRS.filter(
        entry => entry.prsScore !== undefined && entry.prsScore >= targetPRS
    );

    if (goodCycles.length === 0) {
        // 没有达标周期，使用保守估计
        return Math.min(50, historyIRS[0]?.irsScore || 50);
    }

    // 取达标周期的 IRS 平均值作为建议
    const avgGoodIRS = goodCycles.reduce((sum, e) => sum + e.irsScore, 0) / goodCycles.length;

    return Math.round(avgGoodIRS);
}

// ============================================
// Phase 2: 动态基线与漂移检测 (文档 §4-§6)
// ============================================

/** EMA 平滑因子 (α)，值越大对近期数据越敏感 */
const EMA_ALPHA = 0.3;

/**
 * 计算动态基线 (EMA)
 * Baseline = EMA(IRS_history)
 * EMA_t = α * IRS_t + (1-α) * EMA_{t-1}
 * 
 * @param historyIRS 历史 IRS 记录（按时间正序）
 * @returns 动态基线结果
 */
export function calculateDynamicBaseline(historyIRS: HistoryIRSEntry[]): DynamicBaselineResult {
    if (historyIRS.length === 0) {
        return {
            ema: DEFAULT_BASELINE,
            stdDev: 5,
            smoothingFactor: EMA_ALPHA,
        };
    }

    // 按时间正序排列
    const sorted = [...historyIRS].sort((a, b) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    // 计算 EMA
    let ema = sorted[0].irsRaw ?? sorted[0].irsScore;
    for (let i = 1; i < sorted.length; i++) {
        const value = sorted[i].irsRaw ?? sorted[i].irsScore;
        ema = EMA_ALPHA * value + (1 - EMA_ALPHA) * ema;
    }

    // 计算标准差 σ
    const values = sorted.map(e => e.irsRaw ?? e.irsScore);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);

    return {
        ema: Math.round(ema * 10) / 10,
        stdDev: Math.round(stdDev * 10) / 10,
        smoothingFactor: EMA_ALPHA,
    };
}

/**
 * 使用动态基线归一化 IRS
 * IRS = sigmoid((IRS_raw − Baseline) / σ) × 100
 * 
 * @param rawScore 原始累计负载
 * @param baseline 动态基线结果
 * @returns 归一化 IRS (0-100)
 */
export function normalizeIRSWithDynamicBaseline(
    rawScore: number,
    baseline: DynamicBaselineResult
): number {
    const { ema, stdDev } = baseline;
    // 避免除零
    const sigma = stdDev > 0 ? stdDev : 5;

    // z-score 标准化
    const zScore = (rawScore - ema) / sigma;

    // Sigmoid 归一化：映射到 0-100
    // 当 zScore = 0，输出 50；zScore > 0，输出趋向 100
    const normalized = 100 / (1 + Math.exp(-zScore));

    return Math.round(normalized * 10) / 10;
}

/**
 * 权重漂移检测
 * Drift = |W_t(k) − W_t(k−m)|
 * 检测任务特征是否随时间发生系统性变化
 * 
 * @param historyIRS 历史 IRS 记录（需包含 taskWeights）
 * @param windowSize 比较窗口大小
 * @returns 漂移检测结果
 */
export function detectWeightDrift(
    historyIRS: HistoryIRSEntry[],
    windowSize: number = 4
): { driftDetected: boolean; direction: 'increasing' | 'decreasing' | 'stable'; magnitude: number } {
    if (historyIRS.length < windowSize * 2) {
        return { driftDetected: false, direction: 'stable', magnitude: 0 };
    }

    // 计算每个周期的平均任务权重向量
    const computeAvgWeight = (weights: TaskWeightVector[]) => {
        if (weights.length === 0) return { c: 0, r: 0, t: 0 };
        const sum = weights.reduce(
            (acc, w) => ({
                c: acc.c + w.complexity,
                r: acc.r + w.risk,
                t: acc.t + w.timeCost,
            }),
            { c: 0, r: 0, t: 0 }
        );
        return {
            c: sum.c / weights.length,
            r: sum.r / weights.length,
            t: sum.t / weights.length,
        };
    };

    // 最近窗口 vs 之前窗口
    const recent = historyIRS.slice(0, windowSize);
    const previous = historyIRS.slice(windowSize, windowSize * 2);

    const recentWeights = recent.flatMap(e => e.taskWeights || []);
    const previousWeights = previous.flatMap(e => e.taskWeights || []);

    if (recentWeights.length === 0 || previousWeights.length === 0) {
        return { driftDetected: false, direction: 'stable', magnitude: 0 };
    }

    const avgRecent = computeAvgWeight(recentWeights);
    const avgPrevious = computeAvgWeight(previousWeights);

    // 计算漂移幅度（欧几里得距离）
    const drift = Math.sqrt(
        Math.pow(avgRecent.c - avgPrevious.c, 2) +
        Math.pow(avgRecent.r - avgPrevious.r, 2) +
        Math.pow(avgRecent.t - avgPrevious.t, 2)
    );

    // 判断漂移方向
    const recentTotal = avgRecent.c + avgRecent.r + avgRecent.t;
    const previousTotal = avgPrevious.c + avgPrevious.r + avgPrevious.t;

    const DRIFT_THRESHOLD = 0.5; // 漂移阈值
    const driftDetected = drift > DRIFT_THRESHOLD;
    const direction = recentTotal > previousTotal ? 'increasing' :
        recentTotal < previousTotal ? 'decreasing' : 'stable';

    return {
        driftDetected,
        direction,
        magnitude: Math.round(drift * 100) / 100,
    };
}

/**
 * Cooldown 重排目标函数
 * min Σ Load_i
 * 
 * 给定需要进入冷却期，推荐移除哪些任务以达到目标负载
 * 使用贪心算法：优先移除高负载、低优先级的任务
 * 
 * @param tasks 当前周期的任务列表
 * @param currentLoad 当前总负载
 * @param targetLoad 目标负载（默认为 OVERLOAD_THRESHOLD 的 80%）
 * @returns 冷却建议
 */
export function calculateCooldownRecommendation(
    tasks: Array<{ id: string; title: string; load: number; priority?: string }>,
    currentLoad: number,
    targetLoad?: number
): CooldownRecommendation {
    const target = targetLoad ?? OVERLOAD_THRESHOLD * 0.8;
    const reduction = currentLoad - target;

    if (reduction <= 0) {
        return {
            suggestedTasks: [],
            targetLoad: target,
            currentLoad,
            reduction: 0,
        };
    }

    // 按负载降序排序（高负载优先移除）
    // 如果有优先级，低优先级优先移除
    const priorityOrder: Record<string, number> = {
        URGENT: 4,
        HIGH: 3,
        MEDIUM: 2,
        LOW: 1,
        NONE: 0,
    };

    const sortedTasks = [...tasks].sort((a, b) => {
        // 首先按优先级升序（低优先级先）
        const priorityDiff = (priorityOrder[a.priority || 'NONE'] || 0) -
            (priorityOrder[b.priority || 'NONE'] || 0);
        if (priorityDiff !== 0) return priorityDiff;
        // 然后按负载降序（高负载先）
        return b.load - a.load;
    });

    const suggestedTasks: string[] = [];
    let removedLoad = 0;

    for (const task of sortedTasks) {
        if (removedLoad >= reduction) break;
        suggestedTasks.push(task.id);
        removedLoad += task.load;
    }

    return {
        suggestedTasks,
        targetLoad: target,
        currentLoad,
        reduction: Math.round(removedLoad * 10) / 10,
    };
}

// ============================================
// Phase 3: AI 增强估算
// ============================================

/**
 * AI 增强的任务因子估算
 * 基于任务标题、描述和上下文智能推断 IRS 因子
 * 
 * @param title 任务标题
 * @param description 任务描述
 * @param context 额外上下文（如项目类型、历史数据）
 * @returns 估算的 IRS 因子和置信度
 */
export function aiEstimateTaskFactors(
    title: string,
    description?: string,
    context?: {
        projectType?: string;       // 项目类型（软件开发、营销、咨询等）
        historicalAvg?: {           // 历史平均值
            complexity: number;
            risk: number;
            timeCost: number;
        };
        estimate?: number;          // 预估工时（小时）
    }
): {
    factors: IRSTaskFactors;
    confidence: number;             // 0-1 置信度
    reasoning: string[];            // 推理依据
} {
    const text = `${title} ${description || ''}`.toLowerCase();
    const reasoning: string[] = [];

    // 初始值：使用历史平均或默认中等
    let complexity = context?.historicalAvg?.complexity ?? 3;
    let risk = context?.historicalAvg?.risk ?? 2;
    let timeCost = context?.historicalAvg?.timeCost ?? 3;

    // ===== 复杂度分析 =====
    const complexityPatterns = [
        { patterns: /重构|架构|设计系统|微服务|分布式/, level: 5, label: '系统架构' },
        { patterns: /集成|API对接|第三方|迁移|优化性能/, level: 4, label: '技术集成' },
        { patterns: /开发|实现|编写|创建|构建/, level: 3, label: '标准开发' },
        { patterns: /修复|调整|更新|配置|部署/, level: 2, label: '维护任务' },
        { patterns: /测试|文档|检查|review/, level: 2, label: '辅助任务' },
        { patterns: /简单|快速|小改|minor/, level: 1, label: '简单任务' },
    ];

    for (const { patterns, level, label } of complexityPatterns) {
        if (patterns.test(text)) {
            complexity = level;
            reasoning.push(`复杂度=${level}(${label})`);
            break;
        }
    }

    // ===== 风险分析 =====
    const riskPatterns = [
        { patterns: /生产|线上|prod|紧急|urgent|安全|security/, level: 5, label: '生产/安全' },
        { patterns: /支付|交易|金融|财务|数据库迁移/, level: 4, label: '高风险操作' },
        { patterns: /核心|关键|critical|重要/, level: 3, label: '核心功能' },
        { patterns: /新功能|feature|实验|探索/, level: 2, label: '新特性' },
        { patterns: /测试|demo|poc|原型/, level: 1, label: '实验性' },
    ];

    for (const { patterns, level, label } of riskPatterns) {
        if (patterns.test(text)) {
            risk = level;
            reasoning.push(`风险=${level}(${label})`);
            break;
        }
    }

    // ===== 时间成本分析 =====
    if (context?.estimate) {
        // 如果有预估工时，直接使用
        if (context.estimate <= 2) timeCost = 1;
        else if (context.estimate <= 4) timeCost = 2;
        else if (context.estimate <= 8) timeCost = 3;
        else if (context.estimate <= 16) timeCost = 4;
        else timeCost = 5;
        reasoning.push(`耗时=${timeCost}(预估${context.estimate}h)`);
    } else {
        const timePatterns = [
            { patterns: /大量|全面|完整|重写|全部/, level: 5, label: '大规模' },
            { patterns: /研究|调研|学习|探索|分析/, level: 4, label: '研究型' },
            { patterns: /开发|实现|构建/, level: 3, label: '标准' },
            { patterns: /修改|更新|调整/, level: 2, label: '小改' },
            { patterns: /快速|简单|小|临时|hotfix/, level: 1, label: '快速' },
        ];

        for (const { patterns, level, label } of timePatterns) {
            if (patterns.test(text)) {
                timeCost = level;
                reasoning.push(`耗时=${level}(${label})`);
                break;
            }
        }
    }

    // ===== 重复任务检测 =====
    const isRecurrent = /每周|每日|每月|定期|周期|维护|常规|日常|weekly|daily|routine/.test(text);
    if (isRecurrent) {
        reasoning.push('检测为重复任务(-0.2)');
    }

    // ===== 项目类型加权 =====
    if (context?.projectType) {
        const typeAdjustments: Record<string, { c?: number; r?: number; t?: number }> = {
            '软件开发': { c: 0.2, r: 0 },
            '营销活动': { r: -0.5, t: 0.3 },
            '咨询服务': { c: 0.3, r: 0.2 },
            '运维维护': { c: -0.3, r: 0.5 },
        };
        const adj = typeAdjustments[context.projectType];
        if (adj) {
            complexity += adj.c ?? 0;
            risk += adj.r ?? 0;
            timeCost += adj.t ?? 0;
            reasoning.push(`项目类型调整: ${context.projectType}`);
        }
    }

    // 确保值在有效范围内
    complexity = Math.max(1, Math.min(5, Math.round(complexity * 10) / 10));
    risk = Math.max(1, Math.min(5, Math.round(risk * 10) / 10));
    timeCost = Math.max(1, Math.min(5, Math.round(timeCost * 10) / 10));

    // 计算置信度
    const hasPatternMatch = reasoning.length > 0;
    const hasContext = !!context?.estimate || !!context?.projectType;
    let confidence = 0.5;
    if (hasPatternMatch) confidence += 0.2;
    if (hasContext) confidence += 0.2;
    if (description && description.length > 50) confidence += 0.1;

    return {
        factors: {
            complexity,
            risk,
            timeCost,
            isRecurrent,
            estimate: context?.estimate,
        },
        confidence: Math.min(1, confidence),
        reasoning,
    };
}

/**
 * 获取周期健康状态摘要
 * 用于 AI 对话中的上下文
 */
export function getCycleHealthSummary(
    irsScore: number,
    prsScore: number | undefined,
    historyIRS: HistoryIRSEntry[]
): {
    status: 'healthy' | 'warning' | 'critical';
    message: string;
    suggestions: string[];
} {
    const cooldown = checkCooldownNeeded(historyIRS);
    const baseline = calculateDynamicBaseline(historyIRS);

    const suggestions: string[] = [];
    let status: 'healthy' | 'warning' | 'critical' = 'healthy';
    let message = '';

    if (irsScore >= RISK_THRESHOLDS.high) {
        status = 'critical';
        message = `当前周期压力过高 (IRS ${irsScore}%)，已超过健康阈值。`;
        suggestions.push('建议立即减少任务量或推迟非紧急任务');
        suggestions.push('考虑将部分任务移至下一周期');
    } else if (irsScore >= RISK_THRESHOLDS.moderate) {
        status = 'warning';
        message = `当前周期压力较高 (IRS ${irsScore}%)，接近警戒线。`;
        suggestions.push('建议控制新增任务');
    } else {
        message = `当前周期压力正常 (IRS ${irsScore}%)。`;
    }

    if (cooldown.needed) {
        status = 'critical';
        suggestions.push(cooldown.recommendation || '建议安排休息');
    }

    if (prsScore !== undefined && prsScore < 60) {
        suggestions.push(`上周期效能较低 (PRS ${prsScore}%)，建议调整任务规划策略`);
    }

    // 与历史基线对比
    if (irsScore > baseline.ema + baseline.stdDev) {
        suggestions.push(`当前负载高于历史基线 (EMA ${baseline.ema}±${baseline.stdDev})`);
    }

    return { status, message, suggestions };
}
