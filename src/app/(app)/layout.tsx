import { Suspense } from "react";
import { AppShellWrapper } from "@/components/layout/app-shell-wrapper";
import { ConfigProvider } from "@/contexts/config-context";
import { getConfig } from "@/lib/config";
import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
    const siteName = await getConfig("general.site_name", "StartNoow");
    return {
        title: {
            default: `${siteName} - The Intelligent OS for Business`,
            template: `%s - ${siteName}`,
        },
        description: "An Agentic AI team hub that combines Projects and Docs. The IDE for your team.",
    };
}

export default function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <ConfigProvider>
            <Suspense fallback={
                <div className="flex h-screen items-center justify-center bg-background">
                    <div className="text-sm text-muted-foreground">加载中...</div>
                </div>
            }>
                <AppShellWrapper>{children}</AppShellWrapper>
            </Suspense>
        </ConfigProvider>
    );
}
