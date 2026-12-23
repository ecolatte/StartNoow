'use client'

import * as React from 'react'
import {
    ListFilter,
    MapPin,
    Briefcase,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface ClientFilterValues {
    region?: string[]
    industry?: string[]
}

interface ClientFilterProps {
    filters: ClientFilterValues
    onFiltersChange: (filters: ClientFilterValues) => void
    regions?: string[]
    industries?: string[]
}

export function ClientFilter({
    filters,
    onFiltersChange,
    regions = [],
    industries = [],
}: ClientFilterProps) {
    // 计算当前激活的筛选数量
    const activeCount = React.useMemo(() => {
        let count = 0
        if (filters.region?.length) count++
        if (filters.industry?.length) count++
        return count
    }, [filters])

    // 切换区域筛选
    const toggleRegion = (region: string) => {
        const current = filters.region || []
        const newRegions = current.includes(region)
            ? current.filter(r => r !== region)
            : [...current, region]
        onFiltersChange({
            ...filters,
            region: newRegions.length > 0 ? newRegions : undefined,
        })
    }

    // 切换行业筛选
    const toggleIndustry = (industry: string) => {
        const current = filters.industry || []
        const newIndustries = current.includes(industry)
            ? current.filter(i => i !== industry)
            : [...current, industry]
        onFiltersChange({
            ...filters,
            industry: newIndustries.length > 0 ? newIndustries : undefined,
        })
    }

    // 清除所有筛选
    const clearAll = () => {
        onFiltersChange({})
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                        "h-7 w-7 text-muted-foreground hover:text-foreground transition-colors",
                        activeCount > 0 && "text-primary"
                    )}
                >
                    <ListFilter className="h-3.5 w-3.5" />
                    {activeCount > 0 && (
                        <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-[10px] text-primary-foreground flex items-center justify-center">
                            {activeCount}
                        </span>
                    )}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="flex items-center justify-between">
                    <span className="text-xs">筛选</span>
                    {activeCount > 0 && (
                        <button
                            onClick={clearAll}
                            className="text-xs text-muted-foreground hover:text-foreground"
                        >
                            清除
                        </button>
                    )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />

                {/* 区域筛选 */}
                {regions.length > 0 && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <MapPin className="h-4 w-4 mr-2" />
                            <span>区域</span>
                            {filters.region?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.region.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            {regions.map(region => (
                                <DropdownMenuCheckboxItem
                                    key={region}
                                    checked={filters.region?.includes(region)}
                                    onCheckedChange={() => toggleRegion(region)}
                                >
                                    {region}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}

                {/* 行业筛选 */}
                {industries.length > 0 && (
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                            <Briefcase className="h-4 w-4 mr-2" />
                            <span>行业</span>
                            {filters.industry?.length ? (
                                <span className="ml-auto text-xs text-muted-foreground">
                                    {filters.industry.length}
                                </span>
                            ) : null}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="w-48 max-h-64 overflow-y-auto">
                            {industries.map(industry => (
                                <DropdownMenuCheckboxItem
                                    key={industry}
                                    checked={filters.industry?.includes(industry)}
                                    onCheckedChange={() => toggleIndustry(industry)}
                                >
                                    {industry}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
