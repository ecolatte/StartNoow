'use client'

import * as React from 'react'
import { Bot, Check, User, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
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

export interface Member {
    id: string
    name: string | null
    email: string
    avatarUrl: string | null
    memberType?: 'human' | 'ai'
    subtitle?: string | null
}

interface AssigneeSelectorProps {
    value: string | null
    onChange: (value: string | null) => void
    members: Member[]
    size?: 'sm' | 'default'
    className?: string
    portalContainer?: HTMLElement | null
    emptyLabel?: string
    onOpen?: () => void
}

const MEMBER_PICKER_CONTENT_CLASS =
    'flex max-h-[min(var(--radix-popover-content-available-height,22rem),22rem)] flex-col overflow-hidden p-0'
const MEMBER_PICKER_LIST_CLASS =
    'min-h-0 flex-1 max-h-[min(calc(var(--radix-popover-content-available-height,22rem)_-_2.25rem),18rem)] overscroll-contain'

export function AssigneeSelector({
    value,
    onChange,
    members,
    size = 'default',
    className,
    portalContainer,
    emptyLabel = '指派',
    onOpen,
}: AssigneeSelectorProps) {
    const [open, setOpen] = React.useState(false)

    const selectedMember = members.find(m => m.id === value)
    const selectedLabel = selectedMember
        ? selectedMember.name || selectedMember.email || selectedMember.subtitle || '未命名成员'
        : null

    return (
        <Popover
            open={open}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen)
                if (nextOpen) onOpen?.()
            }}
        >
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size={size === 'sm' ? 'sm' : 'default'}
                    className={cn(
                        'gap-1.5 px-2 justify-start',
                        size === 'sm' && 'h-7 text-xs',
                        className
                    )}
                >
                    {selectedMember ? (
                        <>
                            <Avatar className="h-5 w-5">
                                <AvatarImage src={selectedMember.avatarUrl || undefined} />
                                <AvatarFallback className="text-[10px]">
                                    {selectedMember.memberType === 'ai'
                                        ? <Bot className="h-3 w-3" />
                                        : getAvatarInitials(selectedMember.name, selectedMember.email)}
                                </AvatarFallback>
                            </Avatar>
                            <span className="hidden sm:inline whitespace-nowrap" title={selectedLabel || undefined}>
                                {selectedLabel && selectedLabel.length > 12
                                    ? selectedLabel.slice(0, 12) + '...'
                                    : selectedLabel}
                            </span>
                            {selectedMember.memberType === 'ai' ? (
                                <Badge variant="outline" className="hidden md:inline-flex h-5 px-1.5 text-[10px] font-normal">
                                    AI
                                </Badge>
                            ) : null}
                        </>
                    ) : (
                        <>
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="hidden sm:inline text-muted-foreground">{emptyLabel}</span>
                        </>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent className={cn('w-56', MEMBER_PICKER_CONTENT_CLASS)} align="start" container={portalContainer}>
                <Command className="min-h-0 flex-1">
                    <CommandInput placeholder="搜索成员..." />
                    <CommandList
                        className={MEMBER_PICKER_LIST_CLASS}
                        onWheel={(event) => event.stopPropagation()}
                    >
                        <CommandEmpty>未找到成员</CommandEmpty>
                        <CommandGroup>
                            <CommandItem
                                value="unassigned 取消指派"
                                onSelect={() => {
                                    onChange(null)
                                    setOpen(false)
                                }}
                            >
                                <X className="h-4 w-4 text-muted-foreground" />
                                <span>取消指派</span>
                                {!value && (
                                    <Check className="ml-auto h-4 w-4" />
                                )}
                            </CommandItem>
                            {members.map((member) => (
                                <CommandItem
                                    key={member.id}
                                    value={`${member.name || ''} ${member.email || ''} ${member.subtitle || ''}`.trim()}
                                    onSelect={() => {
                                        onChange(member.id)
                                        setOpen(false)
                                    }}
                                    className="gap-2"
                                >
                                    <Avatar className="h-6 w-6">
                                        <AvatarImage src={member.avatarUrl || undefined} />
                                        <AvatarFallback className="text-[10px]">
                                            {member.memberType === 'ai'
                                                ? <Bot className="h-3 w-3" />
                                                : getAvatarInitials(member.name, member.email)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0 flex-1 text-left">
                                        <div className="flex items-center gap-2">
                                            <div className="truncate">{member.name || member.email || member.subtitle || '未命名成员'}</div>
                                            {member.memberType === 'ai' ? (
                                                <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal">
                                                    AI
                                                </Badge>
                                            ) : null}
                                        </div>
                                        {(member.subtitle || (member.name && member.email)) ? (
                                            <div className="truncate text-xs text-muted-foreground">
                                                {member.subtitle || member.email}
                                            </div>
                                        ) : null}
                                    </div>
                                    {value === member.id && (
                                        <Check className="ml-auto h-4 w-4" />
                                    )}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    )
}
