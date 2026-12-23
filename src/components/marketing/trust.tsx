"use client";

import { useLanguage } from "@/components/marketing/language-provider";
import { motion } from "framer-motion";

export function Trust() {
    const { t, language } = useLanguage();

    const logoRows = language === "cn"
        ? [
            [
                { name: "Next.js" },
                { name: "Vercel" },
                { name: "Deepseek" },
                { name: "Tencent Cloud" },
                { name: "Alibaba Cloud" },
            ]
        ]
        : [
            [
                { name: "Next.js" },
                { name: "Vercel" },
                { name: "Deepseek" },
                { name: "Tencent Cloud" },
                { name: "Alibaba Cloud" },
            ],
            [
                { name: "OpenAI" },
                { name: "Google" },
                { name: "xAI" },
            ]
        ];

    return (
        <section className="py-24 bg-black border-t border-white/5">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
                <h2 className="text-lg font-medium text-zinc-500 mb-12">
                    {t.trust.title}
                </h2>

                <div className="flex flex-col gap-12 opacity-70">
                    {logoRows.map((row, rowIndex) => (
                        <div key={rowIndex} className="flex flex-wrap justify-center items-center gap-12 md:gap-24">
                            {row.map((logo, index) => (
                                <motion.div
                                    key={logo.name}
                                    initial={{ opacity: 0, y: 10 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    transition={{ delay: (rowIndex * 5 + index) * 0.1 }}
                                    className="group relative h-8 md:h-10 w-auto grayscale hover:grayscale-0 transition-all duration-300 cursor-pointer"
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="text-xl font-bold text-zinc-600 group-hover:text-white transition-colors">{logo.name}</span>
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
