'use client'

import * as React from 'react'
import { Building2, X, Loader2 } from 'lucide-react'
import * as VisuallyHidden from '@radix-ui/react-visually-hidden'

import {
    Dialog,
    DialogContent,
    DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient, type CreateClientInput } from '@/app/actions/client'
import { ClientIndustrySelector } from './client-industry-selector'
import { ClientRegionSelector } from './client-region-selector'

interface CreateClientDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    workspaceId: string | null
    onSuccess: () => void
    knownIndustries?: string[]
}

export function CreateClientDialog({
    open,
    onOpenChange,
    workspaceId,
    onSuccess,
    knownIndustries = [],
}: CreateClientDialogProps) {
    const dialogContentRef = React.useRef<HTMLDivElement>(null)
    const [loading, setLoading] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)

    // Form state
    const [name, setName] = React.useState('')
    const [region, setRegion] = React.useState<string | null>(null)
    const [industry, setIndustry] = React.useState<string | null>(null)

    const resetForm = () => {
        setName('')
        setRegion(null)
        setIndustry(null)
        setError(null)
    }

    const submitData = async () => {
        if (!workspaceId || !name.trim()) return

        setLoading(true)
        setError(null)

        try {
            const data: CreateClientInput = {
                workspaceId,
                name: name.trim(),
                region: region || undefined,
                industry: industry || undefined,
            }

            const result = await createClient(data)

            if (result.success) {
                resetForm()
                onSuccess()
            } else {
                setError(result.message)
            }
        } catch (err) {
            setError('创建客户失败')
        } finally {
            setLoading(false)
        }
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        submitData()
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            if (e.metaKey || e.ctrlKey) {
                e.preventDefault()
                submitData()
            } else if (e.target instanceof HTMLInputElement) {
                // 阻止默认的 Enter 提交行为（“删除之前的Enter快捷键”）
                // 仅允许 Cmd+Enter 或点击按钮提交
                e.preventDefault()
            }
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => {
            if (!v) resetForm()
            onOpenChange(v)
        }}>
            <DialogContent
                ref={dialogContentRef}
                className="sm:max-w-[500px] p-0 gap-0"
                showCloseButton={false}
            >
                <VisuallyHidden.Root>
                    <DialogTitle>新建客户</DialogTitle>
                </VisuallyHidden.Root>

                {/* Header */}
                <div className="flex items-center justify-between px-4 h-12 shrink-0 border-b">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                            <Building2 className="w-4 h-4" />
                            <span className="font-medium text-foreground">新建客户</span>
                        </div>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => onOpenChange(false)}
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="flex flex-col flex-1 overflow-hidden">
                    <div className="flex-1 overflow-y-auto px-4 py-2 space-y-4">
                        {/* Name Input */}
                        <div className="space-y-2">
                            <Input
                                id="name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="输入客户名称"
                                className="border-0 px-0 text-2xl font-semibold placeholder:text-muted-foreground/40 focus-visible:ring-0 shadow-none h-auto bg-transparent"
                                autoFocus
                                required
                            />
                        </div>

                        {/* Properties Row */}
                        <div className="flex items-center gap-2">
                            <ClientRegionSelector
                                value={region}
                                onChange={setRegion}
                                portalContainer={dialogContentRef.current}
                            />
                            <ClientIndustrySelector
                                value={industry}
                                onChange={setIndustry}
                                options={knownIndustries}
                                portalContainer={dialogContentRef.current}
                            />
                        </div>
                    </div>

                    {error && (
                        <div className="px-6 py-2">
                            <div className="text-sm text-red-500 bg-red-50 dark:bg-red-950/20 p-2 rounded">
                                {error}
                            </div>
                        </div>
                    )}

                    <div className="flex items-center justify-end gap-2 px-4 h-12 border-t bg-muted/20">
                        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onOpenChange(false)}>
                            取消
                        </Button>
                        <Button type="submit" size="sm" className="h-7" disabled={loading || !name.trim()}>
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    创建中...
                                </>
                            ) : (
                                <>
                                    创建客户
                                    <span className="ml-2 text-xs text-muted-foreground/60">⌘↵</span>
                                </>
                            )}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
