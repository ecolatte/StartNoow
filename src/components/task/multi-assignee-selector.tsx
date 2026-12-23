'use client'

import * as React from 'react'
import { Check, X, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { Member } from './assignee-selector'

interface MultiAssigneeSelectorProps {
  value: string[]
  onChange: (userIds: string[]) => void
  members: Member[]
  size?: 'sm' | 'default'
  className?: string
  portalContainer?: HTMLElement | null
  emptyLabel?: string
}

const MEMBER_PICKER_CONTENT_CLASS =
  'flex max-h-[min(var(--radix-popover-content-available-height,24rem),24rem)] flex-col overflow-hidden p-0'
const MEMBER_PICKER_LIST_CLASS =
  'min-h-0 flex-1 max-h-[min(calc(var(--radix-popover-content-available-height,24rem)_-_2.25rem),18rem)] overscroll-contain'

export function MultiAssigneeSelector({
  value,
  onChange,
  members,
  size = 'default',
  className,
  portalContainer,
  emptyLabel = '指派给',
}: MultiAssigneeSelectorProps) {
  const [open, setOpen] = React.useState(false)

  const selectedMembers = members.filter(m => value.includes(m.id))

  const toggleMember = (memberId: string) => {
    if (value.includes(memberId)) {
      onChange(value.filter(id => id !== memberId))
    } else {
      onChange([...value, memberId])
    }
  }

  const removeMember = (memberId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(value.filter(id => id !== memberId))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={cn(
            'gap-1.5 justify-start',
            size === 'sm' ? 'h-7 px-2 text-xs' : 'h-9 px-3',
            className
          )}
        >
          {selectedMembers.length === 0 ? (
            <>
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">{emptyLabel}</span>
            </>
          ) : selectedMembers.length === 1 ? (
            <>
              <Avatar className="h-5 w-5">
                <AvatarImage src={selectedMembers[0].avatarUrl || undefined} />
                <AvatarFallback className="text-[10px]">
                  {(selectedMembers[0].name || selectedMembers[0].email).slice(0, 2)}
                </AvatarFallback>
              </Avatar>
              <span className="truncate max-w-[100px]">
                {selectedMembers[0].name || selectedMembers[0].email}
              </span>
            </>
          ) : (
            <>
              <div className="flex -space-x-1">
                {selectedMembers.slice(0, 3).map(member => (
                  <Avatar key={member.id} className="h-5 w-5 border-2 border-background">
                    <AvatarImage src={member.avatarUrl || undefined} />
                    <AvatarFallback className="text-[8px]">
                      {(member.name || member.email).slice(0, 1)}
                    </AvatarFallback>
                  </Avatar>
                ))}
              </div>
              <span className="text-xs">{selectedMembers.length}人</span>
            </>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className={cn('w-64', MEMBER_PICKER_CONTENT_CLASS)} align="start" container={portalContainer}>
        <Command className="min-h-0 flex-1">
          <CommandInput placeholder="搜索成员..." />
          <CommandList
            className={MEMBER_PICKER_LIST_CLASS}
            onWheel={(event) => event.stopPropagation()}
          >
            <CommandEmpty>未找到成员</CommandEmpty>
            <CommandGroup>
              {members.map(member => {
                const isSelected = value.includes(member.id)
                return (
                  <CommandItem
                    key={member.id}
                    value={member.name || member.email}
                    onSelect={() => toggleMember(member.id)}
                    className="flex items-center gap-2"
                  >
                    <div className={cn(
                      'flex h-4 w-4 items-center justify-center rounded-sm border',
                      isSelected ? 'bg-primary border-primary' : 'border-muted'
                    )}>
                      {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                    </div>
                    <Avatar className="h-6 w-6">
                      <AvatarImage src={member.avatarUrl || undefined} />
                      <AvatarFallback className="text-[10px]">
                        {(member.name || member.email).slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="flex-1 truncate">
                      {member.name || member.email}
                    </span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>

        {/* 已选择的成员 */}
        {selectedMembers.length > 0 && (
          <div className="max-h-24 overflow-y-auto border-t p-2 overscroll-contain">
            <div className="flex flex-wrap gap-1">
              {selectedMembers.map(member => (
                <Badge
                  key={member.id}
                  variant="secondary"
                  className="gap-1 pr-1"
                >
                  {member.name || member.email}
                  <button
                    onClick={(e) => removeMember(member.id, e)}
                    className="ml-1 rounded-full hover:bg-muted"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
