/**
 * Tool Result Builder
 * 工具结果构建器 - 确保返回格式一致且语义明确
 */

import type { ToolResult, ToolResultWithNavigation, NavigationDirective } from './types'

/**
 * 构建成功的工具结果
 * @param message 成功消息（不带前缀）
 * @param data 返回数据
 * @returns 格式化的成功结果
 */
export function buildSuccessResult(message: string, data?: unknown): ToolResult {
  return {
    success: true,
    message,
    successMessage: `✓ ${message}`,
    data,
  }
}

/**
 * 构建失败的工具结果
 * @param message 失败消息（不带前缀）
 * @param error 详细错误信息（可选）
 * @returns 格式化的失败结果
 */
export function buildErrorResult(message: string, error?: string): ToolResult {
  return {
    success: false,
    message,
    errorMessage: `✗ ${message}`,
    error: error || message,
  }
}

/**
 * 构建带导航的成功结果
 * @param message 成功消息（不带前缀）
 * @param data 返回数据
 * @param navigation 导航指令
 * @returns 格式化的带导航成功结果
 */
export function buildSuccessResultWithNavigation(
  message: string,
  data: unknown,
  navigation: NavigationDirective
): ToolResultWithNavigation {
  return {
    success: true,
    message,
    successMessage: `✓ ${message}`,
    data,
    navigation,
  }
}

/**
 * 构建带导航的失败结果
 * @param message 失败消息（不带前缀）
 * @param error 详细错误信息
 * @param navigation 导航指令（可选，通常失败时不需要导航）
 * @returns 格式化的带导航失败结果
 */
export function buildErrorResultWithNavigation(
  message: string,
  error?: string,
  navigation?: NavigationDirective
): ToolResultWithNavigation {
  return {
    success: false,
    message,
    errorMessage: `✗ ${message}`,
    error: error || message,
    navigation,
  }
}
