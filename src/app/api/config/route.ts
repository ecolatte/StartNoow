import { NextResponse } from "next/server"
import { getPublicConfigs } from "@/lib/config"

export const dynamic = "force-dynamic"

// GET - 获取公开配置（前端可用）
export async function GET() {
  try {
    const configs = await getPublicConfigs()
    return NextResponse.json({ configs })
  } catch (error) {
    console.error("获取配置失败:", error)
    return NextResponse.json({ configs: {} })
  }
}
