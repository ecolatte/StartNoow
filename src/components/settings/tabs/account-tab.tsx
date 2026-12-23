'use client'

import * as React from 'react'
import { useSession } from 'next-auth/react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { updateProfile } from '@/app/actions/settings'
import { sendChangeEmailVerification, verifyAndUpdateEmail } from '@/app/actions/user'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog"
import { ArrowRight, Crown, Loader2 } from 'lucide-react'
import { UpgradePlanDialog } from '@/components/settings/upgrade-plan-dialog'
import { usePricingPlans } from '@/hooks/use-pricing-plans'
import { getPlanName } from '@/lib/plans'

interface AccountTabProps {
    onShowPasswordDialog: () => void
    onShowDeleteAlert: () => void
}

export function AccountTab({ onShowPasswordDialog, onShowDeleteAlert }: AccountTabProps) {
    const { data: session, update: updateSession } = useSession()
    const plans = usePricingPlans('cn')
    const [name, setName] = React.useState('')
    const [isSavingProfile, setIsSavingProfile] = React.useState(false)
    const [profileMessage, setProfileMessage] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const fileInputRef = React.useRef<HTMLInputElement>(null)
    const [showUpgradeDialog, setShowUpgradeDialog] = React.useState(false)

    // Change Email State
    const [showEmailDialog, setShowEmailDialog] = React.useState(false)
    const [emailStep, setEmailStep] = React.useState<'input' | 'verify'>('input')
    const [newEmail, setNewEmail] = React.useState('')
    const [emailCode, setEmailCode] = React.useState('')
    const [isEmailLoading, setIsEmailLoading] = React.useState(false)
    const [emailMessage, setEmailMessage] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const [countdown, setCountdown] = React.useState(0)

    React.useEffect(() => {
        let timer: NodeJS.Timeout
        if (countdown > 0) {
            timer = setTimeout(() => setCountdown(c => c - 1), 1000)
        }
        return () => {
            if (timer) clearTimeout(timer)
        }
    }, [countdown])

    const handleSendEmailCode = async () => {
        if (!newEmail) return
        setIsEmailLoading(true)
        setEmailMessage(null)
        try {
            const result = await sendChangeEmailVerification(newEmail)
            if (result.success) {
                setEmailStep('verify')
                setEmailMessage({ type: 'success', text: '验证码已发送' })
                setCountdown(90)
            } else {
                setEmailMessage({ type: 'error', text: result.message })
            }
        } catch {
            setEmailMessage({ type: 'error', text: '发送失败' })
        } finally {
            setIsEmailLoading(false)
        }
    }

    const handleVerifyEmail = async () => {
        if (!emailCode) return
        setIsEmailLoading(true)
        setEmailMessage(null)
        try {
            const result = await verifyAndUpdateEmail(newEmail, emailCode)
            if (result.success) {
                await updateSession() // Refresh session
                setShowEmailDialog(false)
                setProfileMessage({ type: 'success', text: '邮箱已更新' })
                setTimeout(() => setProfileMessage(null), 3000)
                // Reset state
                setNewEmail('')
                setEmailCode('')
                setEmailStep('input')
                setCountdown(0)
            } else {
                setEmailMessage({ type: 'error', text: result.message })
            }
        } catch {
            setEmailMessage({ type: 'error', text: '验证失败' })
        } finally {
            setIsEmailLoading(false)
        }
    }

    const userInitial = session?.user?.name?.charAt(0) || session?.user?.email?.charAt(0) || 'U'
    const currentPlanCode = (session?.user as { plan?: string } | undefined)?.plan || 'FREE'
    const currentPlan = plans.find((plan) => plan.code === currentPlanCode) || plans[0]

    React.useEffect(() => {
        if (session?.user?.name) {
            setName(session.user.name)
        }
    }, [session?.user?.name])

    const handleSaveProfile = async () => {
        if (!name.trim() || name === session?.user?.name) return
        setIsSavingProfile(true)
        setProfileMessage(null)
        try {
            const result = await updateProfile(name.trim())
            if (result.success) {
                const savedName = result.name ?? name.trim()
                setName(savedName)
                await updateSession({ name: savedName })
                setProfileMessage({ type: 'success', text: '已保存' })
                setTimeout(() => setProfileMessage(null), 2000)
            } else {
                setProfileMessage({ type: 'error', text: result.message })
            }
        } catch {
            setProfileMessage({ type: 'error', text: '保存失败' })
        } finally {
            setIsSavingProfile(false)
        }
    }

    const [isUploading, setIsUploading] = React.useState(false)

    // Check if session has image (custom property we added)
    // @ts-ignore
    const userImage = session?.user?.image as string | null | undefined

    const handleAvatarClick = () => {
        if (isUploading) return
        fileInputRef.current?.click()
    }

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        if (!file) return

        if (file.size > 2 * 1024 * 1024) {
            toast.error('图片大小不能超过 2MB')
            return
        }

        setIsUploading(true)
        const formData = new FormData()
        formData.append('file', file)

        try {
            const response = await fetch('/api/upload/user-avatar', {
                method: 'POST',
                body: formData,
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.message || '上传失败')
            }

            // Update session with new image
            await updateSession({ image: data.url })
            toast.success('头像已更新')
        } catch (error) {
            console.error('Upload error:', error)
            toast.error(error instanceof Error ? error.message : '上传失败')
        } finally {
            setIsUploading(false)
            // Clear input value
            if (fileInputRef.current) {
                fileInputRef.current.value = ''
            }
        }
    }

    return (
        <div className="space-y-10 animate-in fade-in duration-300">
            {/* 头部信息 */}
            <div className="flex items-start gap-5">
                <div
                    className="group relative h-16 w-16 rounded-full bg-muted flex items-center justify-center text-2xl font-bold text-muted-foreground shrink-0 cursor-pointer overflow-hidden border border-border"
                    onClick={handleAvatarClick}
                >
                    {isUploading ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                    ) : userImage ? (
                        <img
                            src={userImage}
                            alt={name}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        userInitial
                    )}
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-[10px] text-white">更换</span>
                    </div>
                    <input
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        accept="image/*"
                        onChange={handleFileChange}
                        disabled={isUploading}
                    />
                </div>
                <div className="flex-1 space-y-4">
                    <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">用户名称</Label>
                        <div className="flex gap-2">
                            <Input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                onBlur={handleSaveProfile}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.currentTarget.blur()
                                    }
                                }}
                                className="h-9 max-w-[200px]"
                            />
                        </div>
                        {profileMessage && (
                            <p className={cn("text-xs", profileMessage.type === 'success' ? 'text-green-500' : 'text-red-500')}>
                                {profileMessage.text}
                            </p>
                        )}
                    </div>
                </div>
            </div>

            {/* 当前套餐 */}
            <div className="space-y-4">
                <h3 className="text-sm font-semibold text-muted-foreground">当前套餐</h3>
                <button
                    type="button"
                    onClick={() => setShowUpgradeDialog(true)}
                    className="w-full rounded-2xl border border-border bg-muted/30 p-4 text-left transition-colors hover:bg-muted/50"
                >
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Crown className="h-5 w-5" />
                            </div>
                            <div className="space-y-1">
                                <div className="text-sm font-semibold">{getPlanName(currentPlanCode, 'cn')}</div>
                                <p className="text-sm text-muted-foreground">
                                    {currentPlan?.description || '查看当前套餐权益与升级选项'}
                                </p>
                                {currentPlan && (
                                    <p className="text-xs text-muted-foreground/80">
                                        {currentPlan.features.slice(0, 3).join(' · ')}
                                    </p>
                                )}
                            </div>
                        </div>
                        <div className="shrink-0 text-right">
                            <div className="text-lg font-semibold">
                                {currentPlan?.price || '¥0'}
                                {currentPlan?.period && (
                                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                                        {currentPlan.period}
                                    </span>
                                )}
                            </div>
                            <div className="mt-1 inline-flex items-center text-xs font-medium text-primary">
                                查看升级选项
                                <ArrowRight className="ml-1 h-3.5 w-3.5" />
                            </div>
                        </div>
                    </div>
                </button>
            </div>

            {/* 账号安全 */}
            <div className="space-y-6">
                <h3 className="text-sm font-semibold text-muted-foreground">账号安全</h3>

                <div className="space-y-5">
                    {/* 邮箱 */}
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                            <div className="text-sm font-medium">邮件地址</div>
                            <div className="text-xs text-muted-foreground">{session?.user?.email}</div>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => setShowEmailDialog(true)}>更改邮件地址</Button>
                    </div>

                    <Dialog open={showEmailDialog} onOpenChange={setShowEmailDialog}>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>更改邮件地址</DialogTitle>
                                <DialogDescription>
                                    {emailStep === 'input' ? '请输入新的邮件地址，我们将向您发送验证码。' : '请输入发送至新邮箱的验证码。'}
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                {emailStep === 'input' ? (
                                    <div className="space-y-2">
                                        <Label>新邮箱地址</Label>
                                        <Input
                                            value={newEmail}
                                            onChange={(e) => setNewEmail(e.target.value)}
                                            placeholder="name@example.com"
                                        />
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <Label>验证码</Label>
                                        <div className="flex gap-2">
                                            <Input
                                                value={emailCode}
                                                onChange={(e) => setEmailCode(e.target.value)}
                                            />
                                            <Button
                                                variant="outline"
                                                onClick={handleSendEmailCode}
                                                disabled={countdown > 0 || isEmailLoading}
                                                className="w-[120px] shrink-0"
                                            >
                                                {countdown > 0 ? `${countdown}s 后重发` : '重新发送'}
                                            </Button>
                                        </div>
                                        <p className="text-xs text-muted-foreground">验证码已发送至 {newEmail}</p>
                                    </div>
                                )}

                                {emailMessage && (
                                    <p className={cn("text-sm", emailMessage.type === 'success' ? 'text-green-500' : 'text-red-500')}>
                                        {emailMessage.text}
                                    </p>
                                )}
                            </div>
                            <DialogFooter>
                                <Button variant="ghost" onClick={() => setShowEmailDialog(false)}>取消</Button>
                                {emailStep === 'input' ? (
                                    <Button onClick={handleSendEmailCode} disabled={isEmailLoading || !newEmail}>
                                        {isEmailLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        发送验证码
                                    </Button>
                                ) : (
                                    <Button onClick={handleVerifyEmail} disabled={isEmailLoading || !emailCode}>
                                        {isEmailLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        验证并更改
                                    </Button>
                                )}
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    {/* 密码 */}
                    <div className="flex items-center justify-between">
                        <div className="space-y-0.5 flex-1 mr-4">
                            <div className="text-sm font-medium">密码</div>
                            <div className="text-xs text-muted-foreground">更改密码以登录账号。</div>
                        </div>
                        <Button variant="outline" size="sm" onClick={onShowPasswordDialog}>
                            更改密码
                        </Button>
                    </div>
                </div>
            </div>

            <div className="h-px bg-border/40" />

            {/* 底部信息 */}
            <div className="space-y-4 pt-2">
                <div className="space-y-2 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                        <span>入驻日期</span>
                        <span className="font-mono">2025-12-15</span>
                    </div>
                    <div className="flex justify-between">
                        <span>所属团队</span>
                        <span>Team Alpha</span>
                    </div>
                    <div className="flex justify-between">
                        <span>用户 ID</span>
                        <span className="font-mono select-all">{session?.user?.id}</span>
                    </div>
                </div>

                <div className="pt-2">
                    <Button
                        variant="ghost"
                        className="h-auto p-0 text-xs text-red-500 hover:text-red-600 hover:bg-transparent"
                        onClick={onShowDeleteAlert}
                    >
                        删除我的账号
                    </Button>
                </div>
            </div>

            <UpgradePlanDialog open={showUpgradeDialog} onOpenChange={setShowUpgradeDialog} />
        </div>
    )
}
