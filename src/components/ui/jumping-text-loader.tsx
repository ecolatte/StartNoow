"use client"

import { motion } from "framer-motion"

interface JumpingTextLoaderProps {
    text?: string
    className?: string
}

export function JumpingTextLoader({ text = "StartNoow", className }: JumpingTextLoaderProps) {
    const letters = text.split("")

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950">
            <div className="flex gap-1">
                {letters.map((letter, index) => (
                    <motion.span
                        key={index}
                        initial={{ y: 0 }}
                        animate={{ y: [-20, 0] }}
                        transition={{
                            duration: 0.6,
                            repeat: Infinity,
                            repeatType: "reverse",
                            delay: index * 0.1,
                            ease: "easeInOut"
                        }}
                        className="text-2xl font-medium text-white tracking-tight mx-px"
                    >
                        {letter === " " ? "\u00A0" : letter}
                    </motion.span>
                ))}
            </div>
        </div>
    )
}
