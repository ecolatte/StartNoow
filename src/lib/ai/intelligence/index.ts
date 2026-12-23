/**
 * Intelligence Layer
 * 智能分析层 - 导出所有组件
 */

// Types
export type {
  BehaviorType,
  BehaviorLog,
  BehaviorTrackerConfig,
  WeightCategory,
  WeightDimension,
  WeightPreference,
  WeightLearnerConfig,
  WeightUpdateEvent,
  UserProfile,
  ProfileUpdateRequest,
  TaskPrediction,
  ScheduleSuggestion,
  SmartSchedulerConfig,
  TaskContext,
  UserBehaviorStats,
  LearningProgress,
} from './types'

// Behavior Tracker
export {
  BehaviorTracker,
  getBehaviorTracker,
  createBehaviorTracker,
} from './behavior-tracker'

// Weight Learner
export {
  WeightLearner,
  PriorityWeightLearner,
  TimeEstimateWeightLearner,
  getWeightLearner,
  getPriorityWeightLearner,
  getTimeEstimateWeightLearner,
  createWeightLearner,
} from './weight-learner'

// Profile Builder
export {
  ProfileBuilder,
  getProfileBuilder,
  createProfileBuilder,
  buildProfileContext,
} from './profile-builder'

// Smart Scheduler
export {
  SmartScheduler,
  getSmartScheduler,
  createSmartScheduler,
} from './smart-scheduler'

// Persistence
export {
  getOrCreateUserAIProfile,
  updateUserAIProfile,
  loadUserProfile,
  saveUserProfile,
  persistBehaviorLogs,
  queryBehaviorLogs,
  aggregateBehaviorStats,
  cleanupOldBehaviorLogs,
  loadWeightPreferences,
  saveWeightPreference,
  saveWeightPreferences,
  deleteWeightPreferences,
} from './persistence'

// Tracking Utilities
export {
  trackAsync,
  trackTaskCreated,
  trackTaskCompleted,
  trackTaskUpdated,
  trackTaskDeleted,
  trackAIInteraction,
  trackPreferenceSet,
  trackAISuggestionCorrected,
} from './tracking-utils'

// Daily Scheduler
export {
  DailyScheduler,
  getDailyScheduler,
} from './daily-scheduler'
