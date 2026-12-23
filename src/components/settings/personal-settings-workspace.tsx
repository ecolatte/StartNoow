'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { ArrowLeft, User, KeyRound, Loader2, Check, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { getCurrentUser, updateProfile } from '@/app/actions/settings'
import { changePassword } from '@/app/actions/auth'

// ============================================
// UserAvatarUpload Component
// ============================================

interface UserAvatarUploadProps {
    userId: string
    currentAvatar: string | null
    userName: string
    onAvatarUpdated: (newAvatarUrl: string) => void
}

function UserAvatarUpload({ userId, currentAvatar, userName, onAvatarUpdated }: UserAvatarUploadProps) {
    const [isUploading, setIsUploading] = useState(false)
    const [isHovering, setIsHovering] = useState(false)
    const fileInputRef = React.useRef<HTMLInputElement>(null)

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        // 验证文件类型
        if (!file.type.startsWith('image/')) {
            toast.error('请选择图片文件')
            return
        }

        // 验证文件大小 (2MB)
        if (file.size > 2 * 1024 * 1024) {
            toast.error('图片大小不能超过 2MB')
            return
        }

        setIsUploading(true)
        try {
            const formData = new FormData()
            formData.append('file', file)

            const response = await fetch('/api/upload/user-avatar', {
                method: 'POST',
                body: formData,
            })

            if (response.ok) {
                const data = await response.json()
                onAvatarUpdated(data.url)
            } else {
                const error = await response.json()
                toast.error(error.message || '上传失败')
            }
        } catch (error) {
            console.error('Upload error:', error)
            toast.error('上传失败，请稍后重试')
        } finally {
            setIsUploading(false)
            if (fileInputRef.current) {
                fileInputRef.current.value = ''
            }
        }
    }

    return (
        <div className="space-y-2 mb-6 flex justify-center">
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
            />
            <div
                className="relative h-24 w-24 cursor-pointer group"
                onMouseEnter={() => setIsHovering(true)}
                onMouseLeave={() => setIsHovering(false)}
                onClick={() => !isUploading && fileInputRef.current?.click()}
            >
                <Avatar className="h-24 w-24 rounded-full border-2 border-border">
                    {currentAvatar ? (
                        <AvatarImage src={currentAvatar} alt={userName} />
                    ) : (
                        <AvatarFallback className="text-3xl bg-primary/10 text-primary rounded-full">
                            {userName.charAt(0)}
                        </AvatarFallback>
                    )}
                </Avatar>
                {/* Hover overlay */}
                {(isHovering || isUploading) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/60 text-white transition-opacity">
                        {isUploading ? (
                            <Loader2 className="h-6 w-6 animate-spin" />
                        ) : (
                            <>
                                <Upload className="h-5 w-5" />
                                <span className="text-xs mt-1">更换头像</span>
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}

// ============================================
// Main Component
// ============================================

interface PersonalSettingsWorkspaceProps {
    onBack?: () => void
}

export function PersonalSettingsWorkspace({ onBack }: PersonalSettingsWorkspaceProps) {
    const { update } = useSession()
    const [loading, setLoading] = useState(true)
    const [user, setUser] = useState<{
        id?: string
        name?: string | null
        email?: string | null
        phone?: string | null
        avatarUrl?: string | null
        hasPassword?: boolean
    } | null>(null)

    // Profile form state
    const [name, setName] = useState('')
    const [originalName, setOriginalName] = useState('')
    const [isSavingProfile, setIsSavingProfile] = useState(false)
    const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Password form state
    const [currentPassword, setCurrentPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [isSavingPassword, setIsSavingPassword] = useState(false)
    const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Load user data
    useEffect(() => {
        const loadUser = async () => {
            setLoading(true)
            try {
                const userData = await getCurrentUser()
                if (userData) {
                    setUser(userData)
                    setName(userData.name || '')
                    setOriginalName(userData.name || '')
                }
            } catch (error) {
                console.error('Failed to load user:', error)
            } finally {
                setLoading(false)
            }
        }
        loadUser()
    }, [])

    const hasProfileChanges = name.trim() !== originalName

    const handleSaveProfile = async () => {
        if (!hasProfileChanges || !name.trim()) return

        setIsSavingProfile(true)
        setProfileMessage(null)

        try {
            const result = await updateProfile(name.trim())
            if (result.success) {
                const savedName = result.name ?? name.trim()
                setName(savedName)
                setOriginalName(savedName)
                // 手动触发 session 更新
                await update({ name: savedName })
                setProfileMessage({ type: 'success', text: '保存成功' })
                setTimeout(() => setProfileMessage(null), 3000)
            } else {
                setProfileMessage({ type: 'error', text: result.message })
            }
        } catch {
            setProfileMessage({ type: 'error', text: '保存失败' })
        } finally {
            setIsSavingProfile(false)
        }
    }

    const canSubmitPassword = user?.hasPassword
        ? (currentPassword && newPassword && confirmPassword && newPassword === confirmPassword)
        : (newPassword && confirmPassword && newPassword === confirmPassword)

    const handleSavePassword = async () => {
        if (!canSubmitPassword || !user?.id) return

        if (newPassword !== confirmPassword) {
            setPasswordMessage({ type: 'error', text: '两次输入的密码不一致' })
            return
        }

        if (newPassword.length < 6) {
            setPasswordMessage({ type: 'error', text: '新密码长度至少6位' })
            return
        }

        setIsSavingPassword(true)
        setPasswordMessage(null)

        try {
            const result = await changePassword(
                user.id,
                user.hasPassword ? currentPassword : '',
                newPassword
            )
            if (result.success) {
                setCurrentPassword('')
                setNewPassword('')
                setConfirmPassword('')
                setPasswordMessage({ type: 'success', text: result.message })
                // Update local state to reflect that user now has a password
                if (user) {
                    setUser({ ...user, hasPassword: true })
                }
                setTimeout(() => setPasswordMessage(null), 3000)
            } else {
                setPasswordMessage({ type: 'error', text: result.message })
            }
        } catch {
            setPasswordMessage({ type: 'error', text: '保存失败' })
        } finally {
            setIsSavingPassword(false)
        }
    }

    if (loading) {
        return (
            <div className="flex flex-col h-full">
                <div className="flex items-center gap-3 px-6 py-4 border-b border-border/40">
                    <Skeleton className="h-8 w-8 rounded" />
                    <Skeleton className="h-6 w-24" />
                </div>
                <div className="flex-1 p-6 space-y-6">
                    <div className="space-y-4">
                        <Skeleton className="h-4 w-20" />
                        <Skeleton className="h-10 w-full max-w-md" />
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="flex items-center gap-3 px-6 py-4 border-b border-border/40">
                {onBack && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onBack}>
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                )}
                <User className="h-5 w-5 text-muted-foreground" />
                <h1 className="text-lg font-semibold">个人设置</h1>
            </div>

            {/* Content */}
            <ScrollArea className="flex-1">
                <div className="p-6 space-y-8 max-w-xl">
                    {/* 个人信息 */}
                    <section className="space-y-6">
                        <h2 className="text-base font-medium flex items-center gap-2">
                            <User className="h-4 w-4" />
                            个人信息
                        </h2>

                        <div className="space-y-4">
                            {user?.id && (
                                <UserAvatarUpload
                                    userId={user.id}
                                    currentAvatar={user.avatarUrl || null}
                                    userName={user.name || 'User'}
                                    onAvatarUpdated={async (url) => {
                                        setUser({ ...user, avatarUrl: url })
                                        // Update session to reflect new avatar
                                        await update({ image: url })
                                        // 触发全局UI刷新事件
                                        window.dispatchEvent(new CustomEvent('user-avatar-updated', { detail: url }))
                                    }}
                                />
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="name">名字</Label>
                                <Input
                                    id="name"
                                    value={name}
                                    onChange={(e) => {
                                        setName(e.target.value)
                                        setProfileMessage(null)
                                    }}
                                    onBlur={handleSaveProfile}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.currentTarget.blur()
                                        }
                                    }}
                                    placeholder="输入你的姓名"
                                    disabled={isSavingProfile}
                                    className="max-w-md"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label>手机号</Label>
                                <Input
                                    value={user?.phone || ''}
                                    disabled
                                    className="max-w-md bg-muted"
                                />
                                <p className="text-xs text-muted-foreground">手机号不可修改</p>
                            </div>

                            <div className="space-y-2">
                                <Label>邮箱</Label>
                                <Input
                                    value={user?.email || ''}
                                    disabled
                                    className="max-w-md bg-muted"
                                />
                            </div>

                            {profileMessage && (
                                <div className="flex items-center gap-1">
                                    {isSavingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
                                    <span className={cn(
                                        "flex items-center gap-1 text-sm",
                                        profileMessage.type === 'success' ? 'text-green-600' : 'text-red-600'
                                    )}>
                                        {profileMessage.type === 'success' && <Check className="h-4 w-4" />}
                                        {profileMessage.text}
                                    </span>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* 修改密码 */}
                    <section className="space-y-6">
                        <h2 className="text-base font-medium flex items-center gap-2">
                            <KeyRound className="h-4 w-4" />
                            {user?.hasPassword ? '修改密码' : '设置密码'}
                        </h2>

                        <div className="space-y-4">
                            {user?.hasPassword && (
                                <div className="space-y-2">
                                    <Label htmlFor="currentPassword">当前密码</Label>
                                    <Input
                                        id="currentPassword"
                                        type="password"
                                        value={currentPassword}
                                        onChange={(e) => {
                                            setCurrentPassword(e.target.value)
                                            setPasswordMessage(null)
                                        }}
                                        placeholder="输入当前密码"
                                        disabled={isSavingPassword}
                                        className="max-w-md"
                                    />
                                </div>
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="newPassword">新密码</Label>
                                <Input
                                    id="newPassword"
                                    type="password"
                                    value={newPassword}
                                    onChange={(e) => {
                                        setNewPassword(e.target.value)
                                        setPasswordMessage(null)
                                    }}
                                    placeholder="输入新密码"
                                    disabled={isSavingPassword}
                                    className="max-w-md"
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="confirmPassword">确认新密码</Label>
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(e) => {
                                        setConfirmPassword(e.target.value)
                                        setPasswordMessage(null)
                                    }}
                                    placeholder="再次输入新密码"
                                    disabled={isSavingPassword}
                                    className="max-w-md"
                                />
                            </div>

                            <div className="flex items-center gap-4">
                                <Button
                                    onClick={handleSavePassword}
                                    disabled={isSavingPassword || !canSubmitPassword}
                                >
                                    {isSavingPassword && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                                    {user?.hasPassword ? '更新密码' : '设置密码'}
                                </Button>
                                {passwordMessage && (
                                    <span className={cn(
                                        "flex items-center gap-1 text-sm",
                                        passwordMessage.type === 'success' ? 'text-green-600' : 'text-red-600'
                                    )}>
                                        {passwordMessage.type === 'success' && <Check className="h-4 w-4" />}
                                        {passwordMessage.text}
                                    </span>
                                )}
                            </div>
                        </div>
                    </section>
                </div>
            </ScrollArea>
        </div>
    )
}
