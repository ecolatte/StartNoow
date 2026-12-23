"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// 重定向到登录页（登录注册已合并）
export default function RegisterPage() {
    const router = useRouter();

    useEffect(() => {
        router.replace("/login");
    }, [router]);

    return (
        <div className="flex items-center justify-center min-h-[200px]">
            <p className="text-zinc-400">正在跳转...</p>
        </div>
    );
}
