
import { ChevronDown, MapPin, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { useState } from "react"
import { PROVINCES, CITIES } from "@/lib/china-regions"

interface ClientRegionSelectorProps {
    value: string | null
    onChange: (value: string | null) => void
    options?: string[] // Kept for interface compatibility but main source is static data
    portalContainer?: HTMLElement | null
}

export function ClientRegionSelector({
    value,
    onChange,
    portalContainer,
}: ClientRegionSelectorProps) {
    const [open, setOpen] = useState(false)

    // Selection state
    const [activeProvince, setActiveProvince] = useState<string | null>(null)

    const handleSelectCity = (cityCode: string, cityName: string) => {
        if (!activeProvince) return

        const provinceName = PROVINCES.find(p => p.code === activeProvince)?.name

        if (provinceName && cityName) {
            const finalValue = `${provinceName} ${cityName}`
            onChange(finalValue)
            setOpen(false)
        }
    }

    return (
        <Popover open={open} onOpenChange={(v) => {
            setOpen(v)
            if (v && value) {
                // Optional: try to restore activeProvince based on value
                // For now keep it simple and reset or keep previous state if already open
            }
        }}>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    role="combobox"
                    aria-expanded={open}
                    className="h-7 text-xs gap-1 px-2 font-normal text-muted-foreground hover:text-foreground truncate max-w-[200px]"
                >
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{value || "选择地区"}</span>
                    <ChevronDown className="h-3 w-3 opacity-50 shrink-0" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-0" align="end" container={portalContainer}>
                <div className="flex h-[300px] divide-x">
                    {/* Provinces */}
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-2 border-b bg-muted/30 text-xs font-medium text-muted-foreground">省份</div>
                        <div className="flex-1 overflow-y-auto p-1">
                            {PROVINCES.map((p) => (
                                <button
                                    key={p.code}
                                    onClick={() => {
                                        setActiveProvince(p.code)
                                    }}
                                    className={cn(
                                        "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm hover:bg-muted transition-colors text-left",
                                        activeProvince === p.code && "bg-muted font-medium text-primary"
                                    )}
                                >
                                    {p.name}
                                    {activeProvince === p.code && <ChevronRight className="h-3 w-3 opacity-50" />}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Cities */}
                    <div className="flex-1 flex flex-col bg-muted/5 overflow-hidden">
                        <div className="p-2 border-b bg-muted/30 text-xs font-medium text-muted-foreground">城市</div>
                        <div className="flex-1 overflow-y-auto p-1">
                            {activeProvince ? (
                                CITIES[activeProvince]?.map((c) => (
                                    <button
                                        key={c.code}
                                        onClick={() => handleSelectCity(c.code, c.name)}
                                        className="w-full text-left px-2 py-1.5 text-xs rounded-sm hover:bg-primary/10 hover:text-primary transition-colors"
                                    >
                                        {c.name}
                                    </button>
                                )) || <div className="p-2 text-xs text-muted-foreground">无数据</div>
                            ) : (
                                <div className="p-8 text-center text-xs text-muted-foreground">请选择省份</div>
                            )}
                        </div>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    )
}
