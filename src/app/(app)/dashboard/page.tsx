import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { DashboardPageClient } from './page-client'

export default async function DashboardPage({
    searchParams,
}: {
    searchParams: Promise<{ view?: string | string[] }>
}) {
    const { view } = await searchParams
    if (view === 'finance' || (Array.isArray(view) && view.includes('finance'))) {
        redirect('/dashboard')
    }

    return (
        <Suspense fallback={
            <div className="h-full flex items-center justify-center">
                <div className="text-sm text-muted-foreground">加载中...</div>
            </div>
        }>
            <DashboardPageClient />
        </Suspense>
    )
}
