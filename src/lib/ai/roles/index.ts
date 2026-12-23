/**
 * Roles Module
 * 角色配置模块 - 统一入口
 */

// Types
export * from './types'

// Loader
export {
  yamlToProfile,
  createRoleRegistry,
  getDefaultRoleRegistry,
  reloadRoleRegistry,
  getRoleById,
  getRoleByIntent,
  getEnabledRoles,
  getRoleSystemPrompt,
  PREDEFINED_ROLES,
  initWithPredefinedRoles,
} from './loader'
