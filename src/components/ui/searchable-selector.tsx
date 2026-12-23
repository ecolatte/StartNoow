'use client'

import * as React from 'react'
import { Check, Plus, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/components/ui/command'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'

interface SearchableSelectorProps {
    value: string
    onChange: (value: string) => void
    options: Array<string | { label: string; value: string }>
    placeholder?: string
    emptyText?: string
    allowCreate?: boolean
    className?: string
    triggerClassName?: string
    align?: 'start' | 'center' | 'end'
}

export function SearchableSelector({
    value,
    onChange,
    options,
    placeholder = '选择...',
    emptyText = '无匹配结果',
    allowCreate = true,
    className,
    triggerClassName,
    align = 'start',
}: SearchableSelectorProps) {
    const [open, setOpen] = React.useState(false)
    const [searchValue, setSearchValue] = React.useState('')

    const normalizedOptions = options.map((option) =>
        typeof option === 'string'
            ? { label: option, value: option }
            : option
    )

    const filteredOptions = normalizedOptions.filter((option) =>
        option.label.toLowerCase().includes(searchValue.toLowerCase())
    )

    const showCreateOption = allowCreate && searchValue && !options.some(
        (option) => {
            const label = typeof option === 'string' ? option : option.label
            return label.toLowerCase() === searchValue.toLowerCase()
        }
    )

    const displayLabel = normalizedOptions.find((option) => option.value === value)?.label || value

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    size="sm"
                    role="combobox"
                    aria-expanded={open}
                    className={cn(
                        'h-7 text-xs gap-1 px-2 font-normal justify-between',
                        !value && 'text-muted-foreground',
                        'focus:ring-2 focus:ring-blue-500 focus:border-blue-500',
                        triggerClassName
                    )}
                >
                    <span className="truncate">{displayLabel || placeholder}</span>
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className={cn('w-[180px] p-0', className)} align={align}>
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="搜索..."
                        className="h-8 text-xs"
                        value={searchValue}
                        onValueChange={setSearchValue}
                    />
                    <CommandList>
                        <CommandEmpty className="py-2 px-2 text-xs text-muted-foreground">
                            {searchValue ? emptyText : '输入以搜索'}
                        </CommandEmpty>

                        <CommandGroup>
                            {filteredOptions.map((option) => (
                                <CommandItem
                                    key={`${option.value || '__empty'}-${option.label}`}
                                    value={option.label}
                                    onSelect={() => {
                                        onChange(option.value)
                                        setOpen(false)
                                        setSearchValue('')
                                    }}
                                    className="text-xs"
                                >
                                    {option.label}
                                    <Check
                                        className={cn(
                                            'ml-auto h-3 w-3',
                                            value === option.value ? 'opacity-100' : 'opacity-0'
                                        )}
                                    />
                                </CommandItem>
                            ))}
                            {showCreateOption && (
                                <CommandItem
                                    value={searchValue}
                                    onSelect={() => {
                                        onChange(searchValue)
                                        setOpen(false)
                                        setSearchValue('')
                                    }}
                                    className="text-xs text-primary"
                                >
                                    <Plus className="mr-2 h-3 w-3" />
                                    创建 &quot;{searchValue}&quot;
                                </CommandItem>
                            )}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    )
}
