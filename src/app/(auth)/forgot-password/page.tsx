'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { sendVerificationCode, resetPassword } from '@/app/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Smartphone, Lock, Loader2, KeyRound, ArrowLeft, CheckCircle } from 'lucide-react'

export default function ForgotPasswordPage() {
    const router = useRouter()
    const [step, setStep] = useState<'phone' | 'reset' | 'success'>('phone')
    const [phone, setPhone] = useState('')
    const [code, setCode] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [countdown, setCountdown] = useState(0)
    const [loading, setLoading] = useState(false)
    const [sendingCode, setSendingCode] = useState(false)
    const [error, setError] = useState('')

    // 倒计时
    useEffect(() => {
        if (countdown > 0) {
            const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
            return () => clearTimeout(timer)
        }
    }, [countdown])

    // 发送验证码
    const handleSendCode = async () => {
        if (!phone || countdown > 0) return

        setError('')
        setSendingCode(true)

        try {
            const result = await sendVerificationCode(phone)
            if (result.success) {
                setCountdown(60)
            } else {
                setError(result.message)
            }
        } catch {
            setError('发送失败，请重试')
        } finally {
            setSendingCode(false)
        }
    }

    // 验证手机号并进入重置密码步骤
    const handleVerifyPhone = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!phone || !code) return

        setError('')
        setLoading(true)

        try {
            // 这里只验证验证码格式，实际验证在重置密码时进行
            if (code.length !== 6) {
                setError('请输入6位验证码')
                return
            }
            setStep('reset')
        } catch {
            setError('验证失败，请重试')
        } finally {
            setLoading(false)
        }
    }

    // 重置密码
    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newPassword || !confirmPassword) return

        if (newPassword.length < 6) {
            setError('密码长度至少6位')
            return
        }

        if (newPassword !== confirmPassword) {
            setError('两次输入的密码不一致')
            return
        }

        setError('')
        setLoading(true)

        try {
            const result = await resetPassword(phone, code, newPassword)
            if (result.success) {
                setStep('success')
            } else {
                setError(result.message)
            }
        } catch {
            setError('重置失败，请重试')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800 p-4">
            <div className="w-full max-w-md">
                <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-8 space-y-6">
                    {/* Back Link */}
                    <Link
                        href="/login"
                        className="inline-flex items-center text-sm text-slate-500 hover:text-slate-700"
                    >
                        <ArrowLeft className="w-4 h-4 mr-1" />
                        返回登录
                    </Link>

                    {/* Step 1: Phone Verification */}
                    {step === 'phone' && (
                        <>
                            <div className="text-center space-y-2">
                                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-2">
                                    <Smartphone className="w-8 h-8 text-primary" />
                                </div>
                                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                    找回密码
                                </h1>
                                <p className="text-slate-500 dark:text-slate-400 text-sm">
                                    请输入您的手机号，我们将发送验证码
                                </p>
                            </div>

                            <form onSubmit={handleVerifyPhone} className="space-y-4">
                                {/* Phone Input */}
                                <div className="space-y-2">
                                    <Label htmlFor="phone">手机号</Label>
                                    <div className="relative">
                                        <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <Input
                                            id="phone"
                                            type="tel"
                                            placeholder="请输入手机号"
                                            value={phone}
                                            onChange={(e) => setPhone(e.target.value)}
                                            className="pl-10"
                                            maxLength={11}
                                        />
                                    </div>
                                </div>

                                {/* Code Input */}
                                <div className="space-y-2">
                                    <Label htmlFor="code">验证码</Label>
                                    <div className="flex gap-2">
                                        <div className="relative flex-1">
                                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                            <Input
                                                id="code"
                                                type="text"
                                                placeholder="请输入验证码"
                                                value={code}
                                                onChange={(e) => setCode(e.target.value)}
                                                className="pl-10"
                                                maxLength={6}
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={handleSendCode}
                                            disabled={!phone || countdown > 0 || sendingCode}
                                            className="w-28 shrink-0"
                                        >
                                            {sendingCode ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : countdown > 0 ? (
                                                `${countdown}s`
                                            ) : (
                                                '获取验证码'
                                            )}
                                        </Button>
                                    </div>
                                </div>

                                {error && (
                                    <div className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 p-3 rounded-lg">
                                        {error}
                                    </div>
                                )}

                                <Button
                                    type="submit"
                                    className="w-full"
                                    disabled={!phone || !code || loading}
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin mr-2" />
                                            验证中...
                                        </>
                                    ) : (
                                        '下一步'
                                    )}
                                </Button>
                            </form>
                        </>
                    )}

                    {/* Step 2: Reset Password */}
                    {step === 'reset' && (
                        <>
                            <div className="text-center space-y-2">
                                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-2">
                                    <KeyRound className="w-8 h-8 text-primary" />
                                </div>
                                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                    设置新密码
                                </h1>
                                <p className="text-slate-500 dark:text-slate-400 text-sm">
                                    请设置您的新密码
                                </p>
                            </div>

                            <form onSubmit={handleResetPassword} className="space-y-4">
                                {/* New Password */}
                                <div className="space-y-2">
                                    <Label htmlFor="newPassword">新密码</Label>
                                    <div className="relative">
                                        <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <Input
                                            id="newPassword"
                                            type="password"
                                            placeholder="请输入新密码（至少6位）"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="pl-10"
                                        />
                                    </div>
                                </div>

                                {/* Confirm Password */}
                                <div className="space-y-2">
                                    <Label htmlFor="confirmPassword">确认密码</Label>
                                    <div className="relative">
                                        <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <Input
                                            id="confirmPassword"
                                            type="password"
                                            placeholder="请再次输入新密码"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="pl-10"
                                        />
                                    </div>
                                </div>

                                {error && (
                                    <div className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 p-3 rounded-lg">
                                        {error}
                                    </div>
                                )}

                                <Button
                                    type="submit"
                                    className="w-full"
                                    disabled={!newPassword || !confirmPassword || loading}
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin mr-2" />
                                            重置中...
                                        </>
                                    ) : (
                                        '重置密码'
                                    )}
                                </Button>

                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="w-full"
                                    onClick={() => setStep('phone')}
                                >
                                    返回上一步
                                </Button>
                            </form>
                        </>
                    )}

                    {/* Step 3: Success */}
                    {step === 'success' && (
                        <div className="text-center space-y-6">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 mb-2">
                                <CheckCircle className="w-8 h-8 text-green-600" />
                            </div>
                            <div className="space-y-2">
                                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                    密码重置成功
                                </h1>
                                <p className="text-slate-500 dark:text-slate-400 text-sm">
                                    您的密码已成功重置，请使用新密码登录
                                </p>
                            </div>
                            <Button
                                className="w-full"
                                onClick={() => router.push('/login')}
                            >
                                返回登录
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
