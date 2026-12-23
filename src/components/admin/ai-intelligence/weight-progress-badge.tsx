import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

interface WeightProgressBadgeProps {
  confidence: number
  sampleCount: number
  showValue?: boolean
}

function getLearningStatus(confidence: number, sampleCount: number) {
  if (sampleCount < 5) {
    return { label: '初始', color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300' }
  }
  if (confidence < 0.5) {
    return { label: '学习中', color: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900 dark:text-yellow-300' }
  }
  if (confidence < 0.7) {
    return { label: '进行中', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300' }
  }
  return { label: '稳定', color: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300' }
}

export function WeightProgressBadge({
  confidence,
  sampleCount,
  showValue = true,
}: WeightProgressBadgeProps) {
  const status = getLearningStatus(confidence, sampleCount)

  return (
    <Badge variant="outline" className={cn("font-normal", status.color)}>
      {status.label}
      {showValue && (
        <span className="ml-1 opacity-70">{(confidence * 100).toFixed(0)}%</span>
      )}
    </Badge>
  )
}
