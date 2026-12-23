import type { EnterpriseLibraryActivityItem } from './types'

function formatFieldLabel(field: string | null): string {
  switch (field) {
    case 'title':
      return '资料名称'
    case 'description':
      return '描述'
    case 'sourceType':
      return '资料类型'
    case 'sensitivityLevel':
      return '敏感等级'
    case 'allowedAgentTypes':
      return '可用 AI 员工'
    case 'deniedAgentTypes':
      return '禁用 AI 员工'
    case 'canUseForExternalResponse':
      return '对外回复权限'
    case 'requireHumanApproval':
      return '人工确认要求'
    case 'tags':
      return '标签'
    case 'projectId':
      return '关联项目'
    default:
      return field || '资料'
  }
}

export function formatEnterpriseLibraryActivityDescription(activity: EnterpriseLibraryActivityItem): string {
  const userName = activity.user?.name || '未知用户'

  switch (activity.action) {
    case 'UPLOADED':
      return `${userName} 上传了资料`
    case 'UPDATED':
      return `${userName} 更新了${formatFieldLabel(activity.field)}`
    case 'ARCHIVED':
      return `${userName} 归档了资料`
    case 'DELETED':
      return `${userName} 删除了资料`
    case 'RETRY_PARSE':
      return `${userName} 重新发起了解析`
    case 'PARSE_STARTED':
      return `${userName} 开始解析资料`
    case 'PARSE_COMPLETED':
      return `${userName} 完成了解析`
    case 'PARSE_FAILED':
      return `${userName} 解析资料失败`
    case 'ASSET_CANDIDATES_GENERATED':
      return `${userName} 生成了企业资产候选`
    case 'ASSET_CANDIDATE_STATUS_CHANGED':
      return `${userName} 更新了企业资产候选状态`
    default:
      return `${userName} 进行了操作`
  }
}
