"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Check, ArrowRight } from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import { usePricingPlans } from "@/hooks/use-pricing-plans";
import { LimitedFreeBadge } from "@/components/marketing/limited-free-badge";

export function CTA() {
    const { t, language } = useLanguage();
    const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
    const pricingPlans = usePricingPlans(language);

    const pricing = pricingPlans.map((plan) => ({
        code: plan.code,
        name: plan.name,
        price: billingCycle === "monthly" ? plan.price : plan.priceAnnual,
        period: plan.period,
        description: plan.description,
        features: plan.features,
        cta: plan.cta,
        popular: plan.code === "PRO",
    }));

    return (
        <section id="pricing" className="py-24 bg-black relative overflow-hidden">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-12">
                    <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                        {t.pricing.title}
                    </h2>
                    <div className="mt-5 flex justify-center">
                        <LimitedFreeBadge />
                    </div>
                    <p className="mt-4 text-lg text-zinc-400">
                        {t.pricing.subtitle}
                    </p>
                </div>

                {/* Billing Toggle */}
                <div className="flex justify-center mb-12">
                    <div className="relative flex items-center bg-zinc-900 p-1 rounded-full border border-white/10">
                        <button
                            onClick={() => setBillingCycle("monthly")}
                            className={`relative z-10 px-6 py-2 text-sm font-medium rounded-full transition-colors ${billingCycle === "monthly" ? "text-white" : "text-zinc-400 hover:text-white"
                                }`}
                        >
                            {t.pricing.billing.monthly}
                        </button>
                        <button
                            onClick={() => setBillingCycle("yearly")}
                            className={`relative z-10 px-6 py-2 text-sm font-medium rounded-full transition-colors ${billingCycle === "yearly" ? "text-white" : "text-zinc-400 hover:text-white"
                                }`}
                        >
                            {t.pricing.billing.yearly}
                        </button>
                        <div
                            className={`absolute top-1 bottom-1 w-[50%] bg-zinc-800 rounded-full transition-all duration-300 ${billingCycle === "monthly" ? "left-1" : "left-[calc(50%-4px)] translate-x-[4px]"
                                }`}
                        />
                        {/* Save Badge */}
                        <div className="absolute -right-24 top-1/2 -translate-y-1/2 hidden sm:block">
                            <div className="relative">
                                <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-2 h-px bg-blue-500/50" />
                                <span className="bg-blue-500/10 text-blue-400 text-xs font-medium px-2 py-1 rounded border border-blue-500/20 whitespace-nowrap">
                                    {t.pricing.billing.save}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
                    {pricing.map((plan, index) => (
                        <motion.div
                            key={plan.name}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: index * 0.1 }}
                            className="relative flex flex-col rounded-2xl border border-white/10 bg-zinc-900/30 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.28)] saturate-0"
                        >
                            {plan.popular && (
                                <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-zinc-800 px-3 py-1 text-xs font-bold text-zinc-200">
                                    {language === "cn" ? "推荐方案" : "MOST POPULAR"}
                                </div>
                            )}

                            <div className="mb-8">
                                <h3 className="text-lg font-semibold text-zinc-100">{plan.name}</h3>
                                <div className="mt-4 flex items-baseline text-zinc-200">
                                    <span className="text-4xl font-bold tracking-tight text-zinc-200/88">
                                        {plan.price}
                                    </span>
                                    {plan.period && (
                                        <span className="ml-1 text-xl text-zinc-500">
                                            {plan.period}
                                        </span>
                                    )}
                                </div>
                                <p className="mt-4 text-sm text-zinc-400">{plan.description}</p>
                            </div>

                            <ul className="space-y-4 mb-8 flex-1">
                                {plan.features.map((feature) => (
                                    <li key={feature} className="flex items-center gap-3">
                                        <Check className="h-4 w-4 shrink-0 text-zinc-500" />
                                        <span className="text-sm text-zinc-300">{feature}</span>
                                    </li>
                                ))}
                            </ul>

                            <Button
                                disabled
                                className="w-full cursor-not-allowed border border-white/10 bg-zinc-300/75 text-zinc-700 opacity-100 hover:bg-zinc-300/75 disabled:pointer-events-none disabled:opacity-100"
                            >
                                {plan.cta}
                            </Button>
                        </motion.div>
                    ))}
                </div>

                {/* Final CTA */}
                <div className="mt-32 relative rounded-3xl overflow-hidden bg-linear-to-br from-blue-900/50 to-purple-900/50 border border-white/10 p-12 text-center">
                    <div className="absolute inset-0 bg-grid-white/5 mask-[linear-gradient(0deg,transparent,black)]" />
                    <div className="relative z-10">
                        <h2 className="text-3xl sm:text-4xl font-bold text-white mb-6">
                            {t.pricing.finalCta.title}
                        </h2>
                        <p className="text-lg text-zinc-300 mb-8 max-w-2xl mx-auto">
                            {t.pricing.finalCta.description}
                        </p>
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                            <Button
                                size="lg"
                                asChild
                                className="h-12 w-48 bg-white text-black hover:bg-zinc-200 font-medium text-base rounded-full"
                            >
                                <Link href="/register">
                                    {t.pricing.finalCta.primary}
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </Link>
                            </Button>
                            <Button
                                size="lg"
                                variant="outline"
                                asChild
                                className="h-12 w-48 border-white/20 text-white hover:bg-white/10 font-medium text-base rounded-full bg-transparent"
                            >
                                <Link href="/contact">{t.pricing.finalCta.secondary}</Link>
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
