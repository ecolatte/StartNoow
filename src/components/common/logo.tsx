import Image from 'next/image'
import { cn } from '@/lib/utils'

interface LogoProps {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    className?: string
    showText?: boolean
    siteName?: string
}

const sizeMap = {
    sm: 24,
    md: 32,
    lg: 48,
    xl: 64,
}

// 默认网站名称，可通过 props 覆盖
const DEFAULT_SITE_NAME = "StartNoow"

export function Logo({ size = 'md', className, showText = false, siteName = DEFAULT_SITE_NAME }: LogoProps) {
    const dimension = sizeMap[size]

    return (
        <div className={cn('flex items-center gap-2', className)}>
            <div
                className="relative shrink-0"
                style={{ width: dimension, height: dimension }}
            >
                <Image
                    src="/startnoow-logo.svg"
                    alt={`${siteName} Logo`}
                    fill
                    className="object-contain"
                />
            </div>
            {showText && (
                <span className="font-semibold text-foreground">
                    {siteName}
                </span>
            )}
        </div>
    )
}

// 内联 SVG 版本，用于需要自定义颜色的场景
export function LogoIcon({ className, size = 24 }: { className?: string; size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 80 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
        >
            <path d="M38.5 16.866C39.4282 16.3301 40.5718 16.3301 41.5 16.866L59.2846 27.134C60.2128 27.6699 60.7846 28.6603 60.7846 29.7321V50.2679C60.7846 51.3397 60.2128 52.3301 59.2846 52.866L41.5 63.134C40.5718 63.6699 39.4282 63.6699 38.5 63.134L20.7154 52.866C19.7872 52.3301 19.2154 51.3397 19.2154 50.2679V29.7321C19.2154 28.6603 19.7872 27.6699 20.7154 27.134L38.5 16.866Z" fill="#1A1A1A" />
            <path d="M38.5 16.866C39.4282 16.3301 40.5718 16.3301 41.5 16.866L59.2846 27.134C60.2128 27.6699 60.7846 28.6603 60.7846 29.7321V50.2679C60.7846 51.3397 60.2128 52.3301 59.2846 52.866L41.5 63.134C40.5718 63.6699 39.4282 63.6699 38.5 63.134L20.7154 52.866C19.7872 52.3301 19.2154 51.3397 19.2154 50.2679V29.7321C19.2154 28.6603 19.7872 27.6699 20.7154 27.134L38.5 16.866Z" stroke="white" strokeWidth="2" />
            <path d="M59 53.5382C60.2376 52.8236 61 51.5024 61 50.0733V30C61 28.5709 60.5228 27.3425 59.2852 26.628L41.7861 16.5255C40.3642 15.7045 37.7992 16.5263 36.501 17.4999C32.501 20.5 29 28.3134 29 40.5C29 52.6866 34 60.5 38 63C39.3022 63.8139 40 64 41.501 63.6407L59 53.5382Z" fill="url(#paint0_linear_logo)" />
            <path d="M18.7154 29.7676C18.7155 28.5174 19.3827 27.3625 20.4654 26.7373C20.4654 26.7373 34 19.3334 39.9996 16C35.5 18.5 34.5398 18.8793 32.5 23C30.4754 27.0903 29 33.7173 29 40C29 45.2881 30.0536 50.1852 31.5 54C32.9484 57.8201 34.5 60.5 37.4947 62.0127L38.3336 62.4961C38.9086 62.7812 39.4941 62.977 40.0855 63.0791L39.9996 64.0723C39.3955 64.0722 38.7909 63.9151 38.2496 63.6025L37.858 63.3769C37.5597 63.2275 37.2663 63.0577 36.9781 62.8691L20.4654 53.3349C19.3825 52.7097 18.7154 51.5541 18.7154 50.3037V29.7676Z" fill="url(#paint1_linear_logo)" />
            <path d="M40 63.5C34 63 29 52.7025 29 40C29 27.2975 34 17 40 16.5" stroke="white" />
            <defs>
                <linearGradient id="paint0_linear_logo" x1="29.426" y1="33.5624" x2="50.5277" y2="58.614" gradientUnits="userSpaceOnUse">
                    <stop stopColor="white" />
                    <stop offset="1" stopColor="white" stopOpacity="0.2" />
                </linearGradient>
                <linearGradient id="paint1_linear_logo" x1="19" y1="33.5359" x2="32.5" y2="58" gradientUnits="userSpaceOnUse">
                    <stop stopColor="white" stopOpacity="0.2" />
                    <stop offset="1" stopColor="white" />
                </linearGradient>
            </defs>
        </svg>
    )
}
