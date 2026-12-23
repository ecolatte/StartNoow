'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ProjectStatus } from '@prisma/client'

export const PROJECT_STATUS_CONFIG: Record<ProjectStatus, {
  label: string
  icon: React.ReactNode
  color: string
}> = {
  PLANNED: {
    label: '计划中',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className="text-muted-foreground/60" />
      </svg>
    ),
    color: 'text-muted-foreground',
  },
  STARTED: {
    label: '进行中',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className="text-blue-500" />
        <path d="M8 1A7 7 0 0 1 8 15V8Z" fill="currentColor" className="text-blue-500" />
      </svg>
    ),
    color: 'text-blue-500',
  },
  PAUSED: {
    label: '暂停',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className="text-amber-500" />
        <path d="M6 5.5V10.5M10 5.5V10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="text-amber-500" />
      </svg>
    ),
    color: 'text-amber-500',
  },
  COMPLETED: {
    label: '已完成',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="8" fill="currentColor" className="text-primary dark:text-gray-500" />
        <path d="M5 8.5L7 10.5L11 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-white dark:text-black" />
      </svg>
    ),
    color: 'text-primary',
  },
  CANCELED: {
    label: '已取消',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="8" fill="currentColor" className="text-muted-foreground/50" />
        <path d="M5.5 5.5L10.5 10.5M5.5 10.5L10.5 5.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
    color: 'text-muted-foreground',
  },
  BACKLOG: {
    label: '已延期',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" className="text-red-500" />
        <path d="M5 8H11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="text-red-500" />
      </svg>
    ),
    color: 'text-red-500',
  },
  DELETED: {
    label: '已删除',
    icon: (
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-destructive" />
      </svg>
    ),
    color: 'text-destructive',
  },
}

export const PROJECT_SELECTABLE_STATUSES = (Object.keys(PROJECT_STATUS_CONFIG) as ProjectStatus[])
  .filter((status) => status !== 'DELETED')

interface ProjectStatusSelectorProps {
  value: ProjectStatus
  onChange: (status: ProjectStatus) => void
  size?: 'sm' | 'default'
  className?: string
  disabled?: boolean
}

export function ProjectStatusSelector({
  value,
  onChange,
  size = 'default',
  className,
  disabled = false,
}: ProjectStatusSelectorProps) {
  const config = PROJECT_STATUS_CONFIG[value]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={value === 'DELETED' || disabled}>
        <Button
          variant="ghost"
          size={size}
          className={cn(
            'justify-start gap-1.5 rounded-md border-0 bg-transparent font-normal text-muted-foreground shadow-none transition-colors hover:bg-muted/50 hover:text-foreground',
            size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-sm',
            className
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {config?.icon}
          <span>{config?.label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[140px]" align="start">
        {PROJECT_SELECTABLE_STATUSES.map((status) => {
          const statusConfig = PROJECT_STATUS_CONFIG[status]
          const isSelected = value === status

          return (
            <DropdownMenuItem
              key={status}
              onClick={(e) => {
                e.stopPropagation()
                onChange(status)
              }}
              className="gap-2"
            >
              <div className="shrink-0">{statusConfig.icon}</div>
              <span className={cn(size === 'sm' ? 'text-xs' : 'text-sm')}>
                {statusConfig.label}
              </span>
              {isSelected && <Check className="ml-auto h-3 w-3" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
