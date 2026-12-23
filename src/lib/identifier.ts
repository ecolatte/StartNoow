import { pinyin } from 'pinyin-pro'

/**
 * 生成项目识别码
 * 基于项目名称自动生成，支持中文和英文
 *
 * 示例：
 * - "项目管理系统" -> "XMGLXT"
 * - "Product Design" -> "PD"
 * - "客户A项目" -> "KHAXM"
 * - "Marketing Campaign 2024" -> "MC2"
 *
 * @param name 项目名称
 * @param maxLength 最大长度，默认 6
 * @returns 大写字母组成的识别码
 */
export function generateProjectIdentifier(name: string, maxLength: number = 6): string {
  if (!name || name.trim().length === 0) {
    return 'PRJ'
  }

  const trimmedName = name.trim()
  let result = ''

  // 分词处理：按空格分割，或者逐字符处理
  const words = trimmedName.split(/\s+/)

  for (const word of words) {
    if (result.length >= maxLength) break

    // 检查是否包含中文字符
    const hasChinese = /[\u4e00-\u9fa5]/.test(word)

    if (hasChinese) {
      // 中文：提取每个汉字的拼音首字母
      const pinyinResult = pinyin(word, { pattern: 'first', toneType: 'none' })
      // pinyin-pro 返回的是空格分隔的首字母字符串
      const initials = pinyinResult.replace(/\s+/g, '').toUpperCase()
      result += initials
    } else {
      // 英文/数字：提取首字母或数字
      const firstChar = word.charAt(0)
      if (/[a-zA-Z0-9]/.test(firstChar)) {
        result += firstChar.toUpperCase()
      }
    }
  }

  // 如果结果太短，尝试从第一个词提取更多字符
  if (result.length < 2 && words.length > 0) {
    const firstWord = words[0]
    const hasChinese = /[\u4e00-\u9fa5]/.test(firstWord)

    if (hasChinese) {
      // 中文：取前几个字的拼音首字母
      const pinyinResult = pinyin(firstWord.slice(0, 4), { pattern: 'first', toneType: 'none' })
      result = pinyinResult.replace(/\s+/g, '').toUpperCase()
    } else {
      // 英文：取前几个字母
      result = firstWord.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, '')
    }
  }

  // 确保长度在 2-maxLength 之间
  if (result.length < 2) {
    result = 'PRJ'
  } else if (result.length > maxLength) {
    result = result.slice(0, maxLength)
  }

  return result
}

/**
 * 生成唯一的项目识别码
 * 如果生成的识别码已存在，则添加数字后缀
 *
 * @param name 项目名称
 * @param existingIdentifiers 已存在的识别码列表
 * @param maxLength 最大长度，默认 6
 * @returns 唯一的识别码
 */
export function generateUniqueProjectIdentifier(
  name: string,
  existingIdentifiers: string[],
  maxLength: number = 6
): string {
  const baseIdentifier = generateProjectIdentifier(name, maxLength)

  // 如果不存在冲突，直接返回
  if (!existingIdentifiers.includes(baseIdentifier)) {
    return baseIdentifier
  }

  // 添加数字后缀
  let counter = 2
  while (counter < 100) {
    const suffix = counter.toString()
    // 确保总长度不超过 maxLength
    const truncatedBase = baseIdentifier.slice(0, maxLength - suffix.length)
    const newIdentifier = truncatedBase + suffix

    if (!existingIdentifiers.includes(newIdentifier)) {
      return newIdentifier
    }
    counter++
  }

  // 极端情况：使用随机后缀
  const randomSuffix = Math.random().toString(36).substring(2, 4).toUpperCase()
  return baseIdentifier.slice(0, maxLength - 2) + randomSuffix
}

/**
 * 验证项目识别码格式
 *
 * @param identifier 识别码
 * @returns 是否有效
 */
export function isValidProjectIdentifier(identifier: string): boolean {
  // 2-6 个大写字母或数字
  return /^[A-Z0-9]{2,6}$/.test(identifier)
}

/**
 * 获取用户头像的首字母显示
 * - 中文名称：取第一个汉字的拼音前两个字母
 * - 英文名称：取前两个字符
 *
 * 示例：
 * - "张三" -> "ZH"
 * - "John" -> "JO"
 * - "李明" -> "LI"
 * - "Alice Smith" -> "AL"
 *
 * @param name 用户名称
 * @param fallback 当 name 为空时使用的备用字符串（如邮箱）
 * @returns 大写的两个字符
 */
export function getAvatarInitials(name: string | null | undefined, fallback?: string): string {
  const text = name?.trim() || fallback?.trim() || '?'

  if (text === '?') return '?'

  // 获取第一个字符
  const firstChar = text.charAt(0)

  // 检查第一个字符是否是中文
  const isChineseChar = /[\u4e00-\u9fa5]/.test(firstChar)

  if (isChineseChar) {
    // 中文：直接返回第一个字
    return firstChar
  } else {
    // 非中文：取前两个字符
    return text.slice(0, 2).toUpperCase()
  }
}

/**
 * 生成任务ID
 * 随机字符串（与任务名称/编号无关），用于数据库主键。
 *
 * @returns 符合规则的任务ID
 */
export function generateTaskId(): string {
  const timestamp = Date.now().toString(36) // 时间戳转 36 进制
  const rand = () => Math.random().toString(36).slice(2, 10) // 8 位随机字符（a-z0-9）
  // 组合：时间戳 + 多段随机串，确保长度与随机性
  return `${timestamp}${rand()}${rand()}${rand()}`
}

export function formatTaskCode(taskNumber: number | null | undefined): string {
  if (typeof taskNumber !== 'number' || !Number.isFinite(taskNumber) || taskNumber <= 0) return ''
  return `t${taskNumber}`
}

export function formatProjectCode(projectNumber: number | null | undefined): string {
  if (typeof projectNumber !== 'number' || !Number.isFinite(projectNumber) || projectNumber <= 0) return ''
  return `p${projectNumber}`
}

export function formatDocumentCode(documentNumber: number | null | undefined): string {
  if (typeof documentNumber !== 'number' || !Number.isFinite(documentNumber) || documentNumber <= 0) return ''
  return `d${documentNumber}`
}
