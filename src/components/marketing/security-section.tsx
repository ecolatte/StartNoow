"use client"

import React, { useRef, useState, useEffect } from "react"
import { motion, useInView, useReducedMotion } from "framer-motion"
import { Shield, Lock, EyeOff, FileText, Activity, Server, Database } from "lucide-react"
import { cn } from "@/lib/utils"
import { useLanguage } from "@/components/marketing/language-provider"
import { usePageVisibility } from "@/components/marketing/use-page-visibility"

// ============================================
// 1. Matrix/Cyber Background Effect
// ============================================
const MatrixBackground = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const frameRef = useRef<number | null>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const isInView = useInView(containerRef, { amount: 0.15 })
    const prefersReducedMotion = useReducedMotion()
    const isPageVisible = usePageVisibility()

    useEffect(() => {
        if (!isInView || prefersReducedMotion || !isPageVisible) {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current)
                frameRef.current = null
            }
            return
        }

        const canvas = canvasRef.current
        if (!canvas) return

        const ctx = canvas.getContext("2d")
        if (!ctx) return

        let width = canvas.width = window.innerWidth
        let height = canvas.height = window.innerHeight

        const columns = Math.floor(width / 20)
        const drops: number[] = []

        for (let i = 0; i < columns; i++) {
            drops[i] = Math.random() * -100 // Start above the screen randomly
        }

        const chars = "01" // Binary rain

        const draw = () => {
            // Translucent black background for fade effect
            ctx.fillStyle = "rgba(0, 0, 0, 0.05)"
            ctx.fillRect(0, 0, width, height)

            ctx.fillStyle = "#10B981" // Cyber Green
            ctx.font = "14px monospace"

            for (let i = 0; i < drops.length; i++) {
                const text = chars[Math.floor(Math.random() * chars.length)]
                // Only draw sometimes to make it sparse
                if (Math.random() > 0.975) {
                    ctx.fillText(text, i * 20, drops[i] * 20)
                }

                if (drops[i] * 20 > height && Math.random() > 0.975) {
                    drops[i] = 0
                }

                drops[i]++
            }
            frameRef.current = requestAnimationFrame(draw)
        }

        frameRef.current = requestAnimationFrame(draw)

        const handleResize = () => {
            width = canvas.width = window.innerWidth
            height = canvas.height = window.innerHeight
        }

        window.addEventListener("resize", handleResize)
        return () => {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current)
                frameRef.current = null
            }
            window.removeEventListener("resize", handleResize)
        }
    }, [isInView, isPageVisible, prefersReducedMotion])

    return (
        <div ref={containerRef} className="absolute inset-0 z-0 pointer-events-none">
            <canvas
                ref={canvasRef}
                className="absolute inset-0 opacity-[0.07]"
            />
        </div>
    )
}

// ============================================
// 2. 3D Rotating Core (Visual Anchor)
// ============================================
const EncryptionCore = () => {
    return (
        <div className="relative w-64 h-64 md:w-80 md:h-80 mx-auto flex items-center justify-center perspective-[1000px]">
            {/* Outer Rotating Ring 1 - 3D Effect */}
            <motion.div
                className="absolute inset-0 border-2 border-blue-500/30 rounded-full"
                animate={{
                    rotateX: [0, 360],
                    rotateY: [0, 360],
                    rotateZ: [0, 180]
                }}
                transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                style={{ transformStyle: "preserve-3d" }}
            />

            {/* Outer Rotating Ring 2 - Counter Rotation */}
            <motion.div
                className="absolute inset-8 border border-emerald-500/20 rounded-full border-dashed"
                animate={{
                    rotateX: [360, 0],
                    rotateY: [180, 0],
                    rotateZ: [360, 0]
                }}
                transition={{ duration: 25, repeat: Infinity, ease: "linear" }}
                style={{ transformStyle: "preserve-3d" }}
            />

            {/* Geometric Octagon Background */}
            <motion.div
                className="absolute inset-16 border border-blue-400/10 rotate-45"
                animate={{ rotate: [45, 405] }}
                transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
            />

            {/* Pulse Effect */}
            <motion.div
                className="absolute inset-0 bg-blue-500/5 rounded-full filter blur-xl"
                animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.5, 0.2] }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            />

            {/* Core Shield Icon with Floating Effect */}
            <motion.div
                className="relative z-10 flex flex-col items-center justify-center"
                animate={{ y: [-10, 10, -10] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            >
                <div className="relative">
                    <Shield className="w-24 h-24 text-blue-500 drop-shadow-[0_0_20px_rgba(59,130,246,0.6)]" strokeWidth={1} />
                    {/* Inner Lock Animation */}
                    <motion.div
                        className="absolute inset-0 flex items-center justify-center"
                        animate={{ opacity: [0, 1, 0], scale: [0.8, 1, 0.8] }}
                        transition={{ duration: 2, repeat: Infinity }}
                    >
                        <Lock className="w-8 h-8 text-emerald-400" />
                    </motion.div>
                </div>

                <motion.div
                    className="mt-6 font-mono text-xs text-emerald-400 tracking-[0.2em]"
                    animate={{ opacity: [0.5, 1, 0.5] }}
                    transition={{ duration: 2, repeat: Infinity }}
                >
                    SECURE_CORE_ACTIVE
                </motion.div>
            </motion.div>

            {/* Orbiting Particles */}
            <div className="absolute inset-0 animate-spin-slow">
                <motion.div
                    className="absolute top-0 left-1/2 w-2 h-2 bg-blue-400 rounded-full shadow-[0_0_10px_#60A5FA]"
                    animate={{ scale: [1, 1.5, 1] }}
                    transition={{ duration: 1, repeat: Infinity }}
                />
                <motion.div
                    className="absolute bottom-0 left-1/2 w-2 h-2 bg-emerald-400 rounded-full shadow-[0_0_10px_#34D399]"
                    animate={{ scale: [1, 1.5, 1] }}
                    transition={{ duration: 1, repeat: Infinity, delay: 0.5 }}
                />
            </div>
        </div>
    )
}

// ============================================
// 3. Bento Grid Cards (Core Pillars)
// ============================================
interface SecurityCardProps {
    title: string
    desc: string
    icon: React.ReactNode
    children: React.ReactNode
    className?: string
}

const SecurityCard = ({ title, desc, icon, children, className }: SecurityCardProps) => {
    return (
        <motion.div
            className={cn(
                "relative overflow-hidden rounded-xl border border-white/10 bg-black/40 backdrop-blur-sm p-6 group",
                "hover:border-blue-500/50 transition-colors duration-500",
                className
            )}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            whileHover={{ scale: 1.02 }}
        >
            {/* Hover Gradient */}
            <div className="absolute inset-0 bg-gradient-to-br from-blue-500/10 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

            <div className="relative z-10 h-full flex flex-col">
                <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 rounded-lg bg-white/5 text-blue-400 group-hover:text-blue-300 transition-colors">
                        {icon}
                    </div>
                    <h3 className="font-mono text-lg font-bold text-white tracking-tight">{title}</h3>
                </div>

                <div className="flex-1 mb-4 min-h-[100px] flex items-center justify-center bg-black/20 rounded-lg border border-white/5 overflow-hidden">
                    {children}
                </div>

                <p className="text-sm text-gray-400 leading-relaxed font-light">{desc}</p>
            </div>
        </motion.div>
    )
}

// ============================================
// 4. Visualizations for Cards
// ============================================

// Card 1: AES-256 Animation
const EncryptionVisual = () => {
    const [text, setText] = useState("SENSITIVE_DATA")

    useEffect(() => {
        const interval = setInterval(() => {
            const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*"
            const randomStr = Array(14).fill(0).map(() => chars[Math.floor(Math.random() * chars.length)]).join("")
            setText(prev => prev === "SENSITIVE_DATA" ? randomStr : "SENSITIVE_DATA")
        }, 2000)
        return () => clearInterval(interval)
    }, [])

    return (
        <div className="font-mono text-xs text-emerald-400 text-center">
            <div className="mb-2 text-gray-500 text-[10px] uppercase tracking-widest">Database View</div>
            <motion.div
                key={text}
                initial={{ opacity: 0, filter: "blur(4px)" }}
                animate={{ opacity: 1, filter: "blur(0px)" }}
                className="bg-black/50 px-3 py-2 rounded border border-emerald-500/30 shadow-[0_0_10px_rgba(16,185,129,0.2)]"
            >
                {text}
            </motion.div>
        </div>
    )
}

// Card 2: Access Control Visual
const AccessVisual = () => {
    return (
        <div className="relative w-full h-full flex items-center justify-center p-4">
            <div className="flex items-center gap-2">
                <div className="flex flex-col items-center gap-1">
                    <div className="w-8 h-8 rounded bg-gray-700 flex items-center justify-center text-xs">USER</div>
                    <div className="w-0.5 h-8 bg-gray-600" />
                </div>

                <div className="relative z-10">
                    <Shield className="w-8 h-8 text-blue-500" />
                    <motion.div
                        className="absolute inset-0 bg-blue-500/50 rounded-full blur-md"
                        animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0.2, 0.5] }}
                        transition={{ duration: 2, repeat: Infinity }}
                    />
                </div>

                <div className="flex flex-col items-center gap-1">
                    <div className="w-0.5 h-8 bg-gray-600" />
                    <div className="w-8 h-8 rounded bg-emerald-900/50 border border-emerald-500/50 flex items-center justify-center">
                        <Database className="w-4 h-4 text-emerald-500" />
                    </div>
                </div>
            </div>

            {/* Blocked Attempt Animation */}
            <motion.div
                className="absolute top-1/2 left-1/4 w-2 h-2 bg-red-500 rounded-full"
                animate={{ x: [0, 60], opacity: [1, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 0.5 }}
            />
        </div>
    )
}

// Card 3: AI Redaction Visual
const RedactionVisual = () => {
    return (
        <div className="w-full px-4 space-y-2 font-mono text-[10px]">
            <div className="flex gap-2 items-center text-gray-400">
                <span className="text-blue-400">IN:</span>
                <motion.span
                    animate={{ opacity: [1, 0.5, 1] }}
                    transition={{ duration: 2, repeat: Infinity }}
                >
                    Call me at 138-1234-5678
                </motion.span>
            </div>
            <motion.div
                className="h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent w-full"
                animate={{ scaleX: [0.8, 1.2, 0.8], opacity: [0.3, 0.8, 0.3] }}
                transition={{ duration: 3, repeat: Infinity }}
            />
            <div className="flex gap-2 items-center text-emerald-400">
                <span className="text-emerald-500">OUT:</span>
                <span>
                    Call me at
                    <motion.span
                        className="bg-emerald-500/20 px-1 rounded text-emerald-300 ml-1 inline-block"
                        animate={{
                            backgroundColor: ["rgba(16, 185, 129, 0.2)", "rgba(16, 185, 129, 0.4)", "rgba(16, 185, 129, 0.2)"]
                        }}
                        transition={{ duration: 2, repeat: Infinity }}
                    >
                        &lt;PHONE_REDACTED&gt;
                    </motion.span>
                </span>
            </div>
        </div>
    )
}

// Card 4: Audit Log Visual
const AuditVisual = () => {
    return (
        <div className="w-full h-full bg-black/80 p-3 font-mono text-[10px] text-gray-400 overflow-hidden flex flex-col">
            <div className="text-xs text-blue-500 mb-1 border-b border-blue-500/20 pb-1">AUDIT_LOG.LOG</div>
            <motion.div
                animate={{ y: [-20, 0] }}
                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                className="space-y-1"
            >
                <div className="flex gap-2"><span className="text-gray-600">10:01:23</span> <span className="text-emerald-600">ACCESS_GRANT</span> <span className="opacity-50">User_892</span></div>
                <div className="flex gap-2"><span className="text-gray-600">10:01:45</span> <span className="text-blue-600">ENCRYPT_OP</span> <span className="opacity-50">File_22</span></div>
                <div className="flex gap-2"><span className="text-gray-600">10:02:12</span> <span className="text-emerald-600">ACCESS_GRANT</span> <span className="opacity-50">User_101</span></div>
                <div className="flex gap-2"><span className="text-gray-600">10:03:00</span> <span className="text-red-500">BLOCKED_IP</span> <span className="opacity-50">192.168.x.x</span></div>
            </motion.div>
        </div>
    )
}

// ============================================
// Main Component: SecuritySection
// ============================================
export function SecuritySection() {
    const { t } = useLanguage()
    const s = t.security

    return (
        <section className="relative w-full py-24 bg-black overflow-hidden border-y border-white/5">
            <MatrixBackground />

            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">

                {/* 1. Headline */}
                <div className="text-center max-w-3xl mx-auto mb-20 space-y-6">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5 }}
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 font-mono text-sm tracking-wider uppercase mb-4"
                    >
                        <Shield className="w-4 h-4" />
                        {s.badge}
                    </motion.div>

                    <h2 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tighter text-white">
                        {s.title} <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">{s.titleHighlight}</span>
                    </h2>

                    <p className="text-lg md:text-xl text-gray-400 leading-relaxed max-w-2xl mx-auto">
                        {s.description} <span className="text-white font-medium">{s.descriptionHighlight}</span>。
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">

                    {/* 2. Visual Anchor (Left on Desktop, Top on Mobile) */}
                    <motion.div
                        className="lg:col-span-1 flex flex-col items-center justify-center order-first lg:order-none mb-12 lg:mb-0"
                        initial={{ opacity: 0, x: -50 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.8 }}
                    >
                        <EncryptionCore />

                        <div className="mt-8 grid grid-cols-2 gap-4 w-full max-w-xs">
                            <div className="bg-white/5 border border-white/10 p-3 rounded text-center">
                                <div className="text-2xl font-mono font-bold text-white">{s.stats.uptime}</div>
                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">{s.stats.uptimeLabel}</div>
                            </div>
                            <div className="bg-white/5 border border-white/10 p-3 rounded text-center">
                                <div className="text-2xl font-mono font-bold text-emerald-400">{s.stats.compliance}</div>
                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">{s.stats.complianceLabel}</div>
                            </div>
                        </div>
                    </motion.div>

                    {/* 3. The 4 Core Pillars (Bento Grid) */}
                    <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">

                        <SecurityCard
                            title={s.cards.encryption.title}
                            desc={s.cards.encryption.desc}
                            icon={<Lock className="w-5 h-5" />}
                        >
                            <EncryptionVisual />
                        </SecurityCard>

                        <SecurityCard
                            title={s.cards.isolation.title}
                            desc={s.cards.isolation.desc}
                            icon={<Server className="w-5 h-5" />}
                        >
                            <AccessVisual />
                        </SecurityCard>

                        <SecurityCard
                            title={s.cards.redaction.title}
                            desc={s.cards.redaction.desc}
                            icon={<EyeOff className="w-5 h-5" />}
                        >
                            <RedactionVisual />
                        </SecurityCard>

                        <SecurityCard
                            title={s.cards.audit.title}
                            desc={s.cards.audit.desc}
                            icon={<Activity className="w-5 h-5" />}
                        >
                            <AuditVisual />
                        </SecurityCard>

                    </div>
                </div>

                {/* Bottom Compliance Strip */}
                <motion.div
                    className="mt-20 pt-8 border-t border-white/10 flex flex-wrap justify-center gap-8 md:gap-16 opacity-50 grayscale hover:grayscale-0 transition-all duration-500"
                    initial={{ opacity: 0 }}
                    whileInView={{ opacity: 0.5 }}
                >
                    <div className="flex items-center gap-2 font-mono text-xl font-bold text-white"><Shield className="w-6 h-6" /> {s.compliance.gdpr}</div>
                    <div className="flex items-center gap-2 font-mono text-xl font-bold text-white"><Lock className="w-6 h-6" /> {s.compliance.soc2}</div>
                    <div className="flex items-center gap-2 font-mono text-xl font-bold text-white"><FileText className="w-6 h-6" /> {s.compliance.iso}</div>
                </motion.div>

            </div>
        </section>
    )
}
