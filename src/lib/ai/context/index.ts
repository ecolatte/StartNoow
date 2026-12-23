/**
 * Context Module
 * 上下文管理模块导出入口
 */

// ============================================
// Types
// ============================================

export type {
    // Enhanced Context Types
    StaticContext,
    DynamicContext,
    ConversationContext,
    ContextMeta,
    EnhancedContextBundle,
    // Conversation Types
    ConversationSummary,
    KeyEntity,
    PendingAction,
    CompressedMessage,
    MessageImportance,
    ToolCallSummary,
    TurnState,
    RAGResults,
    // Options Types
    ContextManagerOptions,
    GetContextOptions,
    AddMessageOptions,
    WindowOptimizerOptions,
    SummaryGeneratorOptions,
    EntityTrackerOptions,
    // Optimizer Types
    OptimizedContext,
    ExtractedEntity,
} from './types'

// ============================================
// Context Manager
// ============================================

export {
    ContextManager,
    getContextManager,
    resetContextManager,
} from './context-manager'

// ============================================
// Context Cache
// ============================================

export {
    StaticContextCache,
    SessionContextCache,
    getStaticCache,
    getSessionCache,
    resetAllCaches,
} from './context-cache'

// ============================================
// Summary Generator
// ============================================

export {
    ConversationSummaryGenerator,
    getSummaryGenerator,
    resetSummaryGenerator,
} from './summary-generator'

// ============================================
// Message Compressor
// ============================================

export {
    MessageCompressor,
    getMessageCompressor,
    resetMessageCompressor,
} from './message-compressor'

// ============================================
// Entity Tracker
// ============================================

export {
    EntityTracker,
    getEntityTracker,
    resetEntityTracker,
} from './entity-tracker'

// ============================================
// Window Optimizer
// ============================================

export {
    ContextWindowOptimizer,
    getWindowOptimizer,
    resetWindowOptimizer,
} from './window-optimizer'

// ============================================
// NEW: Context Enrichment (extracted from chat/route.ts)
// ============================================

export { enrichProjectContext, findLastCreatedTask } from './enrichment'
export type { EnrichedContextData, LastCreatedTaskInfo } from './enrichment'
export { getAvailableProjectsList } from './search'
