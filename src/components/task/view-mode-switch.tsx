'use client'

import * as React from 'react'
import { List, LayoutGrid } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip'

export type ViewMode = 'list' | 'board'

interface ViewModeSwitchProps {
    value: ViewMode
    onChange: (mode: ViewMode) => void
}

export function ViewModeSwitch({ value, onChange }: ViewModeSwitchProps) {
    return (
        <TooltipProvider delayDuration={300}>
            <div className="flex items-center border rounded-md p-0.5">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                                'h-6 w-6 rounded-sm',
                                value === 'list' && 'bg-muted'
                            )}
                            onClick={() => onChange('list')}
                        >
                            <List className="h-3.5 w-3.5" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                        <p>列表视图</p>
                    </TooltipContent>
                </Tooltip>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                                'h-6 w-6 rounded-sm',
                                value === 'board' && 'bg-muted'
                            )}
                            onClick={() => onChange('board')}
                        >
                            <LayoutGrid className="h-3.5 w-3.5" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                        <p>看板视图</p>
                    </TooltipContent>
                </Tooltip>
            </div>
        </TooltipProvider>
    )
}
