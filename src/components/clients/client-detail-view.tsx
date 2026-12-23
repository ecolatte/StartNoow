'use client'

import * as React from 'react'
import {
    Building2,
    MapPin,
    Briefcase,
    Phone,
    Mail,
    User,
    FileText,
    Receipt,
    Copy,
    Check,
    Edit,
    Plus,
    Trash2,
    Star,
    DollarSign,
    TrendingUp,
    TrendingDown,
    ArrowLeft,
    ChevronRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import {
    getClientDetails,
    deleteContact,
    getClientPermissions,
    type ClientDetails,
    type ClientContact,
    updateClient,
} from '@/app/actions/client'
import { WorkspaceBreadcrumb } from '@/components/workbench/workspace-breadcrumb'
import { EditClientDialog } from './edit-client-dialog'
import { AddContactDialog } from './add-contact-dialog'
import { ClientRegionSelector } from './client-region-selector'
import { ClientIndustrySelector } from './client-industry-selector'

interface ClientDetailViewProps {
    clientId: string
    workspaceId?: string
    onUpdate?: () => void
    onBack?: () => void
    knownRegions?: string[]
    knownIndustries?: string[]
}

export function ClientDetailView({
    clientId,
    workspaceId,
    onUpdate,
    onBack,
    knownRegions = [],
    knownIndustries = []
}: ClientDetailViewProps) {
    const [client, setClient] = React.useState<ClientDetails | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [showEditDialog, setShowEditDialog] = React.useState(false)
    const [showAddContactDialog, setShowAddContactDialog] = React.useState(false)
    const [isEditingName, setIsEditingName] = React.useState(false)
    const [editingName, setEditingName] = React.useState('')
    const [copiedField, setCopiedField] = React.useState<string | null>(null)
    const [editingContact, setEditingContact] = React.useState<ClientContact | null>(null)
    // 权限状态
    const [permissions, setPermissions] = React.useState({
        canCreate: false,
        canRead: false,
        canUpdate: false,
        canDelete: false,
        canManage: false, // MANAGE 权限控制统计数据显示
    })

    // Billing Edit State
    const [isEditingBilling, setIsEditingBilling] = React.useState(false)
    const [billingForm, setBillingForm] = React.useState({
        address: '',
        phone: '',
    })

    const handleStartEditingBilling = () => {
        if (!client) return
        setBillingForm({
            address: client.address || '',
            phone: client.phone || '',
        })
        setIsEditingBilling(true)
    }

    const handleSaveBilling = async () => {
        if (!client) return
        try {
            const res = await updateClient(client.id, billingForm)
            if (res.success) {
                setClient(prev => prev ? { ...prev, ...billingForm } : null)
                onUpdate?.()
                setIsEditingBilling(false)
            }
        } catch (e) {
            console.error(e)
        }
    }

    const handleNameSave = async () => {
        if (!client || !editingName.trim() || editingName === client.name) {
            setIsEditingName(false)
            return
        }
        try {
            const res = await updateClient(client.id, { name: editingName })
            if (res.success) {
                setClient(prev => prev ? { ...prev, name: editingName } : null)
                onUpdate?.()
            }
        } catch (e) {
            console.error(e)
        }
        setIsEditingName(false)
    }

    // Fetch client details
    const fetchClient = React.useCallback(async () => {
        setLoading(true)
        try {
            const data = await getClientDetails(clientId)
            setClient(data)
            // 如果有 workspaceId，加载权限
            if (workspaceId) {
                const perms = await getClientPermissions(workspaceId)
                setPermissions(perms)
            }
        } catch (error) {
            console.error('Failed to fetch client:', error)
        } finally {
            setLoading(false)
        }
    }, [clientId, workspaceId])

    React.useEffect(() => {
        fetchClient()
    }, [fetchClient])

    // 监听 AI 客户操作事件，自动刷新详情
    React.useEffect(() => {
        const handleClientOperation = (event: CustomEvent<{
            action: 'create' | 'update' | 'delete' | 'addContact'
            clientId?: string
        }>) => {
            const { action, clientId: eventClientId } = event.detail
            // 如果是当前客户的更新/添加联系人操作，刷新详情
            if (eventClientId === clientId && (action === 'update' || action === 'addContact')) {
                console.log('[ClientDetailView] AI client operation detected, refreshing...', action)
                fetchClient()
            }
        }

        window.addEventListener('ai-client-operation' as any, handleClientOperation)
        return () => {
            window.removeEventListener('ai-client-operation' as any, handleClientOperation)
        }
    }, [clientId, fetchClient])

    const handleCopy = async (text: string, field: string) => {
        await navigator.clipboard.writeText(text)
        setCopiedField(field)
        setTimeout(() => setCopiedField(null), 2000)
    }

    const handleDeleteContact = async (contactId: string) => {
        if (!confirm('确定要删除这个联系人吗？')) return
        const result = await deleteContact(contactId)
        if (result.success) {
            fetchClient()
        }
    }

    const handleBreadcrumbNameEdit = React.useCallback(async (newValue: string) => {
        if (!client || !newValue.trim() || newValue === client.name) {
            return
        }

        try {
            const res = await updateClient(client.id, { name: newValue.trim() })
            if (res.success) {
                setClient(prev => prev ? { ...prev, name: newValue.trim() } : null)
                onUpdate?.()
            }
        } catch (e) {
            console.error(e)
        }
    }, [client, onUpdate])

    const handleUpdateSuccess = () => {
        setShowEditDialog(false)
        setShowAddContactDialog(false)
        setEditingContact(null)
        fetchClient()
        onUpdate?.()
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full text-muted-foreground">
                加载中...
            </div>
        )
    }

    if (!client) {
        return (
            <div className="flex items-center justify-center h-full text-muted-foreground">
                客户不存在
            </div>
        )
    }

    return (
        <Tabs defaultValue="info" className="h-full flex flex-col">
            {/* Header - Breadcrumb Style */}
            <div className="flex items-center justify-between h-10 border-b border-border/40 shrink-0 pl-9 pr-7 bg-background">
                <div className="flex items-center gap-6">
                    <WorkspaceBreadcrumb
                        items={[
                            onBack
                                ? { label: '客户', onClick: onBack }
                                : { label: '客户', href: '/dashboard?view=clients' },
                            { label: client.name, editable: true, onEdit: handleBreadcrumbNameEdit },
                        ]}
                    />

                    <TabsList>
                        <TabsTrigger value="info">
                            客户信息
                        </TabsTrigger>
                        <TabsTrigger value="projects">
                            关联项目
                        </TabsTrigger>
                    </TabsList>
                </div>

                <div className="flex items-center gap-2">
                    <ClientRegionSelector
                        value={client.region}
                        options={knownRegions}
                        onChange={async (val) => {
                            try {
                                const res = await updateClient(client.id, { region: val || '' })
                                if (res.success) {
                                    setClient(prev => prev ? { ...prev, region: val } : null)
                                    onUpdate?.()
                                }
                            } catch (e) {
                                console.error(e)
                            }
                        }}
                    />
                    <ClientIndustrySelector
                        value={client.industry}
                        options={knownIndustries}
                        onChange={async (val) => {
                            try {
                                const res = await updateClient(client.id, { industry: val || '' })
                                if (res.success) {
                                    setClient(prev => prev ? { ...prev, industry: val } : null)
                                    onUpdate?.()
                                }
                            } catch (e) {
                                console.error(e)
                            }
                        }}
                    />
                </div>
            </div>

            {/* Client Info Tab */}
            <TabsContent value="info" className="flex-1 flex flex-col min-h-0 mt-0 overflow-hidden">
                <ScrollArea className="h-full">
                    <div className="flex flex-col gap-10 p-6">
                        {/* Contacts Section */}
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-muted-foreground tracking-wider">
                                    联系人 ({client.contacts.length})
                                </h3>
                            </div>
                            <div className="space-y-3">
                                {client.contacts.length > 0 && (
                                    <div className="grid gap-3">
                                        {client.contacts.map((contact) => (
                                            <ContactCard
                                                key={contact.id}
                                                contact={contact}
                                                onEdit={() => {
                                                    setEditingContact(contact)
                                                    setShowAddContactDialog(true)
                                                }}
                                                onDelete={() => handleDeleteContact(contact.id)}
                                            />
                                        ))}
                                    </div>
                                )}

                                {/* Add Contact Button (Always Visible) */}
                                <button
                                    onClick={() => {
                                        setEditingContact(null)
                                        setShowAddContactDialog(true)
                                    }}
                                    className="w-full h-12 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground border border-dashed border-border/60 rounded-lg hover:bg-muted/30 transition-colors"
                                >
                                    <Plus className="h-4 w-4" />
                                    新建联系人
                                </button>
                            </div>
                        </div>

                        {/* Company contact section */}
                        <div className="group">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-muted-foreground tracking-wider">
                                    公司联系方式
                                </h3>
                                <div className="flex items-center gap-2">
                                    {isEditingBilling ? (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 text-xs text-muted-foreground hover:text-foreground"
                                                onClick={() => setIsEditingBilling(false)}
                                            >
                                                取消
                                            </Button>
                                            <Button
                                                size="sm"
                                                className="h-6 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                                                onClick={handleSaveBilling}
                                            >
                                                保存
                                            </Button>
                                        </>
                                    ) : (
                                        <>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 text-xs gap-1 text-muted-foreground hover:text-foreground"
                                                onClick={() => {
                                                    const lines = [
                                                        `名称: ${client.name}`,
                                                        `注册地址: ${client.address || ''}`,
                                                        `公司电话: ${client.phone || ''}`,
                                                    ]
                                                    navigator.clipboard.writeText(lines.join('\n'))
                                                    setCopiedField('all')
                                                    setTimeout(() => setCopiedField(null), 2000)
                                                }}
                                            >
                                                {copiedField === 'all' ? (
                                                    <Check className="h-3 w-3" />
                                                ) : (
                                                    <Copy className="h-3 w-3" />
                                                )}
                                                复制全部
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 text-xs gap-1 text-muted-foreground hover:text-foreground"
                                                onClick={handleStartEditingBilling}
                                            >
                                                <Edit className="h-3 w-3" />
                                                编辑
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-4">
                                {isEditingBilling ? (
                                    <>
                                        {/* Left Column */}
                                        <div className="space-y-4">
                                            <div className="flex items-center gap-4">
                                                <span className="text-sm text-muted-foreground w-24 shrink-0">公司电话</span>
                                                <Input
                                                    value={billingForm.phone}
                                                    onChange={e => setBillingForm(prev => ({ ...prev, phone: e.target.value }))}
                                                    className="h-8 text-sm flex-1"
                                                />
                                            </div>
                                            <div className="flex items-center gap-4">
                                                <span className="text-sm text-muted-foreground w-24 shrink-0">注册地址</span>
                                                <Input
                                                    value={billingForm.address}
                                                    onChange={e => setBillingForm(prev => ({ ...prev, address: e.target.value }))}
                                                    className="h-8 text-sm flex-1"
                                                />
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        {/* Left Column */}
                                        <div className="space-y-3">
                                            <BillingField
                                                label="公司电话"
                                                value={client.phone}
                                                onCopy={(v) => handleCopy(v, 'phone')}
                                                copied={copiedField === 'phone'}
                                            />
                                            <BillingField
                                                label="注册地址"
                                                value={client.address}
                                                onCopy={(v) => handleCopy(v, 'address')}
                                                copied={copiedField === 'address'}
                                            />
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Bottom Spacer */}
                    </div>
                </ScrollArea>
            </TabsContent>

            {/* Related Projects Tab */}
            <TabsContent value="projects" className="flex-1 flex flex-col min-h-0 mt-0 overflow-hidden">
                <ScrollArea className="h-full">
                    <div className="py-2">
                        {client.projects.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                                <FileText className="h-12 w-12 mb-3 opacity-50" />
                                <p className="text-sm">暂无关联项目</p>
                            </div>
                        ) : (
                            <div>
                                {/* Column Headers matched to project list */}
                                <div className="flex items-center gap-3 px-6 py-2 border-b border-border/40 text-xs text-muted-foreground">
                                    <div className="flex-1">项目名称</div>
                                    <div className="w-24 text-center">状态</div>
                                </div>
                                {client.projects.map((project) => (
                                    <div
                                        key={project.id}
                                        className={cn(
                                            'group flex items-center gap-3 px-6 h-12 border-b border-border/20 last:border-0 hover:bg-muted/50 transition-colors'
                                        )}
                                    >
                                        <div className="flex-1 min-w-0 font-medium truncate">
                                            {project.name}
                                        </div>
                                        <div className="w-24 flex justify-center">
                                            <Badge variant={project.status === 'active' ? 'default' : 'secondary'} className="text-xs font-normal">
                                                {project.status === 'active' ? '进行中' : project.status}
                                            </Badge>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Bottom Spacer */}
                        <div className="h-24" />
                    </div>
                </ScrollArea>
            </TabsContent >

            {/* Dialogs */}
            < EditClientDialog
                open={showEditDialog}
                onOpenChange={setShowEditDialog}
                client={client}
                onSuccess={handleUpdateSuccess}
            />
            <AddContactDialog
                open={showAddContactDialog}
                onOpenChange={(v) => {
                    setShowAddContactDialog(v)
                    if (!v) setEditingContact(null)
                }}
                clientId={clientId}
                contact={editingContact}
                onSuccess={handleUpdateSuccess}
            />
        </Tabs >
    )
}

// Sub-components
function StatCard({
    label,
    value,
    icon,
    valueClassName,
}: {
    label: string
    value: string
    icon: React.ReactNode
    valueClassName?: string
}) {
    return (
        <div className="rounded-md border border-border/40 p-2.5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                {icon}
                {label}
            </div>
            <div className={cn('text-base font-semibold', valueClassName)}>{value}</div>
        </div>
    )
}

function ContactCard({
    contact,
    onEdit,
    onDelete,
}: {
    contact: ClientContact
    onEdit: () => void
    onDelete: () => void
}) {
    return (
        <div className="group flex items-center p-4 border rounded-lg hover:bg-muted/50 transition-colors">
            {/* Avatar */}
            <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center mr-4">
                <User className="h-4 w-4 text-primary" />
            </div>

            {/* Info Columns */}
            <div className="flex flex-1 items-center gap-6 min-w-0">
                {/* Name */}
                <div className="w-[140px] shrink-0 flex items-center gap-2">
                    <span className="font-medium truncate">{contact.name}</span>
                    {contact.isPrimary && (
                        <Badge variant="secondary" className="text-[10px] px-1 h-5">
                            <Star className="h-2.5 w-2.5 mr-0.5" />
                            主要
                        </Badge>
                    )}
                </div>

                {/* Role */}
                <div className="w-[120px] shrink-0 text-sm text-muted-foreground truncate">
                    {contact.role || '-'}
                </div>

                {/* Phone */}
                <div className="w-[140px] shrink-0 text-sm text-muted-foreground flex items-center gap-1.5 truncate">
                    {contact.phone ? (
                        <>
                            <Phone className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{contact.phone}</span>
                        </>
                    ) : (
                        <span className="text-muted-foreground/50">-</span>
                    )}
                </div>

                {/* Email */}
                <div className="flex-1 text-sm text-muted-foreground flex items-center gap-1.5 min-w-0 truncate">
                    {contact.email ? (
                        <>
                            <Mail className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{contact.email}</span>
                        </>
                    ) : (
                        <span className="text-muted-foreground/50">-</span>
                    )}
                </div>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 ml-4 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={onEdit}
                >
                    <Edit className="h-4 w-4" />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                    onClick={onDelete}
                >
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>
        </div>
    )
}

function BillingField({
    label,
    value,
    onCopy,
    copied,
}: {
    label: string
    value: string | null
    onCopy: (value: string) => void
    copied: boolean
}) {
    return (
        <div className="flex items-center gap-4 group/field">
            <span className="text-sm text-muted-foreground w-24 shrink-0">{label}</span>
            <span className={cn("text-sm flex-1 truncate", value ? "font-medium" : "text-muted-foreground/50")}>
                {value || "-"}
            </span>
            {value && (
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover/field:opacity-100 transition-opacity"
                    onClick={() => onCopy(value)}
                >
                    {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
                </Button>
            )}
        </div>
    )
}
