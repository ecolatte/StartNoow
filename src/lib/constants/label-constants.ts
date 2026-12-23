// 标签预设颜色
export const LABEL_COLORS = [
    '#EF4444', // red
    '#F97316', // orange
    '#EAB308', // yellow
    '#22C55E', // green
    '#3B82F6', // blue
    '#8B5CF6', // violet
    '#EC4899', // pink
    '#6B7280', // gray
] as const

// 标签数据类型
export interface LabelData {
    id: string
    name: string
    color: string
    workspaceId: string
}
