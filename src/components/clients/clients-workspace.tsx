'use client'

import * as React from 'react'
import { Search, Plus, Building2, Users, FileText, MapPin, Briefcase } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/stores/ui-store'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { getClientPermissions, getClients, type ClientListItem } from '@/app/actions/client'
import { ClientFilter, type ClientFilterValues } from './client-filter'
import { ClientDetailView, CreateClientDialog } from '@/components/clients'

interface ClientsWorkspaceProps {
    workspaceId: string
    isFocused?: boolean
}

export function ClientsWorkspace({ workspaceId, isFocused = true }: ClientsWorkspaceProps) {
    const setAiContext = useUIStore((state) => state.setAiContext)

    const [clients, setClients] = React.useState<ClientListItem[]>([])
    const [loading, setLoading] = React.useState(true)
    const [searchQuery, setSearchQuery] = React.useState('')
    const [showCreateDialog, setShowCreateDialog] = React.useState(false)
    const [selectedId, setSelectedId] = React.useState<string | null>(null)
    const [filters, setFilters] = React.useState<ClientFilterValues>({})
    const [canReadClients, setCanReadClients] = React.useState(false)
    const [canCreateClients, setCanCreateClients] = React.useState(false)
    const selectedClient = React.useMemo(
        () => clients.find((client) => client.id === selectedId),
        [clients, selectedId]
    )

    useOperationScope({
        workspaceId,
        surface: 'clients',
        subView: selectedId ? 'detail' : 'list',
        rootEntity: {
            type: 'workspace',
            id: workspaceId,
        },
        focusedEntity: selectedId ? {
            type: 'client',
            id: selectedId,
            name: selectedClient?.name,
        } : undefined,
        surfaceState: {
            searchQuery: searchQuery || undefined,
            regionFilters: filters.region,
            industryFilters: filters.industry,
        },
        enabled: isFocused,
    })

    // Fetch clients
    const fetchClients = React.useCallback(async () => {
        if (!workspaceId) return
        setLoading(true)
        try {
            const permissions = await getClientPermissions(workspaceId)
            setCanReadClients(permissions.canRead)
            setCanCreateClients(permissions.canCreate)

            if (!permissions.canRead) {
                setClients([])
                setSelectedId(null)
                return
            }

            const data = await getClients(workspaceId, searchQuery || undefined)
            setClients(data)
        } catch (error) {
            console.error('Failed to fetch clients:', error)
        } finally {
            setLoading(false)
        }
    }, [workspaceId, searchQuery])

    React.useEffect(() => {
        fetchClients()
    }, [fetchClients])

    // Debounced search
    React.useEffect(() => {
        const timer = setTimeout(() => {
            if (workspaceId) {
                fetchClients()
            }
        }, 300)
        return () => clearTimeout(timer)
    }, [searchQuery, workspaceId, fetchClients])

    // 监听 AI 客户操作事件
    React.useEffect(() => {
        const handleClientOperation = (event: CustomEvent<{
            action: 'create' | 'update' | 'delete' | 'addContact'
            clientId?: string
        }>) => {
            const { action, clientId } = event.detail
            console.log('[ClientsWorkspace] AI client operation detected:', action, clientId)

            if (action === 'addContact') {
                return
            }

            fetchClients()

            if (clientId && action !== 'delete') {
                setSelectedId(clientId)
            }
            if (action === 'delete' && selectedId === clientId) {
                setSelectedId(null)
            }
        }

        window.addEventListener('ai-client-operation' as unknown as keyof WindowEventMap, handleClientOperation as EventListener)
        return () => {
            window.removeEventListener('ai-client-operation' as unknown as keyof WindowEventMap, handleClientOperation as EventListener)
        }
    }, [fetchClients, selectedId])

    // Set AI context
    React.useEffect(() => {
        if (!isFocused) return

        if (selectedId) {
            setAiContext('client', selectedId, {
                clientName: selectedClient?.name,
                clientId: selectedId,
            })
        } else {
            setAiContext('clients', undefined, {
                clientCount: clients.length,
            })
        }

        return () => {
            if (isFocused) {
                setAiContext('global')
            }
        }
    }, [setAiContext, selectedId, selectedClient, clients.length, isFocused])

    const handleSelectClient = (clientId: string) => {
        setSelectedId(clientId)
    }

    const handleCreateSuccess = () => {
        setShowCreateDialog(false)
        fetchClients()
    }

    // Computed values for filters
    const regions = React.useMemo(() => {
        const set = new Set<string>()
        clients.forEach(c => c.region && set.add(c.region))
        return Array.from(set).sort()
    }, [clients])

    const industries = React.useMemo(() => {
        const set = new Set<string>()
        clients.forEach(c => c.industry && set.add(c.industry))
        return Array.from(set).sort()
    }, [clients])

    // Filtered clients
    const filteredClients = React.useMemo(() => {
        return clients.filter(client => {
            if (filters.region?.length && (!client.region || !filters.region.includes(client.region))) {
                return false
            }
            if (filters.industry?.length && (!client.industry || !filters.industry.includes(client.industry))) {
                return false
            }
            return true
        })
    }, [clients, filters])

    // Conditional Rendering: Detail View
    if (selectedId) {
        return (
            <div className="h-full flex flex-col overflow-hidden">
                <ClientDetailView
                    clientId={selectedId}
                    workspaceId={workspaceId}
                    onUpdate={fetchClients}
                    onBack={() => setSelectedId(null)}
                    knownRegions={regions}
                    knownIndustries={industries}
                />
            </div>
        )
    }

    if (!loading && !canReadClients) {
        return (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                只有 Workspace Owner 可以查看客户内容
            </div>
        )
    }

    return (
        <div className="flex flex-col h-full overflow-hidden bg-background">
            {/* Header */}
            <div className="flex h-10 items-center justify-between pl-9 pr-7 border-b border-border/40 bg-background shrink-0">
                <div className="flex items-center gap-4">
                    <h1 className="text-sm font-normal text-foreground">客户</h1>
                    <span className="text-xs text-muted-foreground">{filteredClients.length} 个客户</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="relative w-64 rounded-md border border-border/70 bg-muted/65 shadow-xs transition-colors focus-within:border-ring/60 focus-within:bg-background">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/90" />
                        <Input
                            placeholder="搜索客户..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="h-7 border-0 bg-transparent pl-8 text-xs shadow-none placeholder:text-muted-foreground/75 focus-visible:ring-0"
                        />
                    </div>
                    <ClientFilter
                        filters={filters}
                        onFiltersChange={setFilters}
                        regions={regions}
                        industries={industries}
                    />
                    {canCreateClients && (
                        <Button size="sm" onClick={() => setShowCreateDialog(true)} className="h-7 text-xs px-2.5">
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            新建客户
                        </Button>
                    )}
                </div>
            </div>

            {/* Client List */}
            <div className="flex-1 overflow-hidden flex flex-col">
                {/* Column Headers */}
                <div className="flex items-center gap-3 pl-9 pr-8 py-2 border-b border-border/40 text-xs text-muted-foreground">
                    <div className="w-8"></div> {/* Icon placeholder */}
                    <div className="flex-1">名称</div>
                    <div className="w-32 hidden md:block">区域</div>
                    <div className="w-32 hidden md:block">行业</div>
                    <div className="w-24 text-center hidden sm:block">联系人</div>
                    <div className="w-24 text-center hidden sm:block">项目</div>
                </div>

                <ScrollArea className="flex-1">
                    {loading ? (
                        <div className="flex items-center justify-center py-12 text-muted-foreground">
                            加载中...
                        </div>
                    ) : filteredClients.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                            <Building2 className="h-12 w-12 mb-3 opacity-50" />
                            <p className="text-sm">暂无客户</p>
                            {canCreateClients && (
                                <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() => setShowCreateDialog(true)}
                                >
                                    创建第一个客户
                                </Button>
                            )}
                        </div>
                    ) : (
                        <div className="py-2">
                            {filteredClients.map((client) => (
                                <div
                                    key={client.id}
                                    onClick={() => handleSelectClient(client.id)}
                                    className={cn(
                                        'group flex items-center gap-3 pl-9 pr-8 h-12',
                                        'hover:bg-muted/50 cursor-pointer transition-colors'
                                    )}
                                >
                                    {/* Icon */}
                                    <div className="w-8 shrink-0 flex items-center justify-center">
                                        <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                                            <Building2 className="h-3.5 w-3.5" />
                                        </div>
                                    </div>

                                    {/* Name */}
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm font-medium text-foreground truncate">
                                            {client.name}
                                        </div>
                                    </div>

                                    {/* Region */}
                                    <div className="w-32 shrink-0 hidden md:flex items-center text-xs text-muted-foreground">
                                        {client.region ? (
                                            <div className="flex items-center gap-1 truncate">
                                                <MapPin className="h-3 w-3 shrink-0" />
                                                <span className="truncate">{client.region}</span>
                                            </div>
                                        ) : (
                                            <span className="text-muted-foreground/50">-</span>
                                        )}
                                    </div>

                                    {/* Industry */}
                                    <div className="w-32 shrink-0 hidden md:flex items-center text-xs text-muted-foreground">
                                        {client.industry ? (
                                            <div className="flex items-center gap-1 truncate">
                                                <Briefcase className="h-3 w-3 shrink-0" />
                                                <span className="truncate">{client.industry}</span>
                                            </div>
                                        ) : (
                                            <span className="text-muted-foreground/50">-</span>
                                        )}
                                    </div>

                                    {/* Contact Count */}
                                    <div className="w-24 shrink-0 hidden sm:flex items-center justify-center text-xs text-muted-foreground">
                                        <div className="flex items-center gap-1">
                                            <Users className="h-3.5 w-3.5" />
                                            <span>{client.contactCount}</span>
                                        </div>
                                    </div>

                                    {/* Project Count */}
                                    <div className="w-24 shrink-0 hidden sm:flex items-center justify-center text-xs text-muted-foreground">
                                        <div className="flex items-center gap-1">
                                            <FileText className="h-3.5 w-3.5" />
                                            <span>{client.projectCount}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </ScrollArea>
            </div>

            {/* Create Client Dialog */}
            <CreateClientDialog
                open={showCreateDialog}
                onOpenChange={setShowCreateDialog}
                workspaceId={workspaceId}
                onSuccess={handleCreateSuccess}
                knownIndustries={industries}
            />
        </div>
    )
}
