
import { Check, Briefcase, Plus, X, Factory } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { useState } from "react"

interface ClientIndustrySelectorProps {
    value: string | null
    onChange: (value: string | null) => void
    options: string[]
    portalContainer?: HTMLElement | null
}

export function ClientIndustrySelector({
    value,
    onChange,
    options,
    portalContainer,
}: ClientIndustrySelectorProps) {
    const [open, setOpen] = useState(false)
    const [searchValue, setSearchValue] = useState("")

    const filteredOptions = options.filter((option) =>
        option.toLowerCase().includes(searchValue.toLowerCase())
    )

    const showCreateOption = searchValue && !options.some((option) => option.toLowerCase() === searchValue.toLowerCase())

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    role="combobox"
                    aria-expanded={open}
                    className="h-7 text-xs gap-1 px-2 font-normal text-muted-foreground hover:text-foreground"
                >
                    <Factory className="h-3.5 w-3.5" />
                    {value || "添加行业"}
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[180px] p-0" align="end" container={portalContainer}>
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="搜索或创建..."
                        className="h-8 text-xs"
                        value={searchValue}
                        onValueChange={setSearchValue}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && showCreateOption && filteredOptions.length === 0) {
                                // Fallback: if cmdk doesn't auto-select the single item (Create) for some reason, force it.
                                // But normally it does.
                                // Actually, if we are here, there is only 1 item in the list: the "Create" item.
                                // CMD+K normally selects the first item on Enter. 
                                // So this might be redundant, but safe.
                            }
                        }}
                    />
                    <CommandList>
                        <CommandEmpty className="py-2 px-2 text-xs text-muted-foreground">
                            {searchValue ? "无匹配结果" : "输入以创建新行业"}
                        </CommandEmpty>

                        <CommandGroup>
                            {filteredOptions.map((industry) => (
                                <CommandItem
                                    key={industry}
                                    value={industry}
                                    onSelect={(currentValue) => {
                                        onChange(currentValue === value ? null : currentValue)
                                        setOpen(false)
                                        setSearchValue("")
                                    }}
                                    className="text-xs"
                                >
                                    {industry}
                                    <Check
                                        className={cn(
                                            "ml-auto h-3 w-3",
                                            value === industry ? "opacity-100" : "opacity-0"
                                        )}
                                    />
                                </CommandItem>
                            ))}
                            {showCreateOption && (
                                <CommandItem
                                    value={searchValue} // Use searchValue as value to ensure it matches input if cmdk were filtering, but we disabled filter.
                                    onSelect={() => {
                                        onChange(searchValue)
                                        setOpen(false)
                                        setSearchValue("")
                                    }}
                                    className="text-xs text-primary"
                                >
                                    <Plus className="mr-2 h-3 w-3" />
                                    创建 "{searchValue}"
                                </CommandItem>
                            )}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover >
    )
}
