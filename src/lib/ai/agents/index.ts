/**
 * Agents Module
 * 智能体模块 - 统一入口
 */

// Types
export * from './types'

// Base Agent
export { BaseAgent } from './base-agent'

// Main Agent
export {
  MainAgent,
  createMainAgent,
  type MainAgentConfig,
  type ExecuteOptions,
  type ExecuteResult,
} from './main-agent'

// Sub-Agent Manager
export {
  SubAgentManager,
  getSubAgentManager,
  createSubAgentManager,
} from './sub-agent-manager'

// Session Persistence
export {
  createSession,
  getSession,
  getRecentActiveSession,
  listSessions,
  updateSession,
  archiveSession,
  deleteSession,
  addMessage,
  addMessages,
  getSessionMessages,
  getSessionContext,
  generateSessionTitle,
  generateSessionSummary,
  cleanupDeletedSessions,
  archiveInactiveSessions,
  type PersistedSession,
  type PersistedMessage,
  type CreateSessionParams,
  type AddMessageParams,
  type ListSessionsParams,
} from './session-persistence'

// Proactive Monitor
export {
  ProactiveMonitor,
  ConditionEvaluator,
  getProactiveMonitor,
  createProactiveMonitor,
  type ProactiveTrigger,
  type ProactiveNotification,
  type ProactiveAction,
  type ProactivePriority,
  type EvaluationContext,
} from './proactive-monitor'
