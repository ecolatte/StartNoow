import { optionalFeaturesEnabled, isDashboardViewAvailable, isSettingsTabAvailable } from '@/lib/optional-features'
import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"
import { jwtVerify } from "jose"

const SECRET = new TextEncoder().encode(process.env.AUTH_SECRET)
const RUNTIME_MCP_ROUTE_PATTERN =
  /^\/api\/ai\/runs\/[^/]+\/attempts\/[^/]+\/(?:pickup|bundle|preflight|events|blocker|artifacts|completion|lease\/renew|lease\/release)$/

// 验证管理员 JWT token
async function verifyAdminToken(request: NextRequest): Promise<boolean> {
  try {
    const token = request.cookies.get("admin-session-token")?.value
    if (!token) return false

    await jwtVerify(token, SECRET)
    return true
  } catch {
    return false
  }
}

function isRuntimeMcpPublicPath(pathname: string): boolean {
  return (
    pathname === "/api/ai/projects" ||
    pathname === "/api/ai/local-runs/pending" ||
    RUNTIME_MCP_ROUTE_PATTERN.test(pathname)
  )
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  // NextURL 会把回环 IP 规范化为 localhost；重定向保留访问主机以免丢失 Cookie。
  const redirectOrigin = new URL(request.url)
  const host = request.headers.get("host")
  if (host) {
    // Setting URL.host without a port preserves the internal upstream port.
    redirectOrigin.port = ""
    redirectOrigin.host = host
  }

  if (!optionalFeaturesEnabled) {
    if (/^\/api\/ai\/(?:skills|skill-bindings|local-access-tokens)(?:\/|$)/.test(pathname)
      || /^\/api\/ai\/employees\/[^/]+\/skills(?:\/|$)/.test(pathname)) {
      return NextResponse.json({ error: '此功能已在 StartNoow 停用' }, { status: 404 })
    }

    if (/^(?:\/dashboard)?\/(?:clients|ai-execution|ai-console)(?:\/|$)/.test(pathname)) {
      return NextResponse.redirect(new URL('/dashboard', redirectOrigin.origin))
    }

    if (pathname === '/dashboard') {
      const params = request.nextUrl.searchParams
      const view = params.get('view')
      if (params.getAll('view').some((value) => !isDashboardViewAvailable(value))) {
        return NextResponse.redirect(new URL('/dashboard', redirectOrigin.origin))
      }
      if (view === 'settings' && params.getAll('tab').some((tab) => !isSettingsTabAvailable(tab))) {
        return NextResponse.redirect(new URL('/dashboard?view=settings&tab=account', redirectOrigin.origin))
      }
      if (view === 'project' && params.getAll('tab').includes('ai-execution')) {
        const url = new URL(redirectOrigin)
        url.searchParams.delete('tab')
        return NextResponse.redirect(url)
      }
    }
  }

  // 公开路由，不需要登录
  // 注意：/api/chat 等 AI 接口在内部验证用户身份
  const publicPaths = [
    "/login",
    "/api/auth",
    "/api/chat",
    "/api/ai-editor",
    "/api/config",
    "/api/announcements",
    "/api/internal", // 开发测试 API（生产环境会在 API 内部拒绝）
    "/features",
    "/pricing",
    "/about",
    "/blog",
    "/careers",
    "/changelog",
    "/help",
    "/contact",
    "/privacy",
    "/security",
    "/terms",
  ]
  const isPublicPath =
    publicPaths.some((path) => pathname.startsWith(path)) ||
    pathname === "/" ||
    isRuntimeMcpPublicPath(pathname)

  // 静态资源和 Next.js 内部路由
  const isStaticPath =
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")

  // 如果是公开路由或静态资源，直接放行
  if (isPublicPath || isStaticPath) {
    return NextResponse.next()
  }

  // 判断路径类型
  const isApiPath = pathname.startsWith("/api")
  const isAdminPath = pathname.startsWith("/admin")
  const isAdminLoginPath = pathname.startsWith("/admin-login")
  const isAdminApiPath = pathname.startsWith("/api/admin")

  // 管理员登录页面和管理员登录 API 不需要认证
  // 模拟登录状态检查也不需要严格认证（由 API 自己处理）
  if (
    isAdminLoginPath ||
    pathname === "/api/admin/login" ||
    pathname === "/api/admin/login-as"
  ) {
    return NextResponse.next()
  }

  // === 管理员路径认证 ===
  if (isAdminPath || isAdminApiPath) {
    const isValidAdmin = await verifyAdminToken(request)

    // 未登录管理员重定向到管理员登录页
    if (!isValidAdmin) {
      // API 返回 401
      if (isAdminApiPath) {
        return NextResponse.json({ error: "未授权访问" }, { status: 401 })
      }
      // 页面重定向到管理员登录
      const loginUrl = new URL("/admin-login", redirectOrigin.origin)
      loginUrl.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(loginUrl)
    }

    // 管理员已登录，允许访问
    return NextResponse.next()
  }

  // === 普通用户路径认证 ===
  // 检查用户 JWT token（使用 NextAuth 默认 cookie 名称）
  const token = await getToken({
    req: request,
    secret: process.env.AUTH_SECRET,
  })

  // 未登录用户重定向到登录页
  if (!token) {
    const loginUrl = new URL("/login", redirectOrigin.origin)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  // 检查引导完成状态
  // 排除引导页面本身和 API 路由
  const isOnboardingPath = pathname.startsWith("/onboarding")

  if (!isOnboardingPath && !isApiPath && !token.onboardingCompleted) {
    return NextResponse.redirect(new URL("/onboarding", redirectOrigin.origin))
  }

  // 如果用户已完成引导但访问引导页面，重定向到 dashboard
  if (isOnboardingPath && token.onboardingCompleted) {
    return NextResponse.redirect(new URL("/dashboard", redirectOrigin.origin))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * 匹配所有路径，除了：
     * - api/auth (NextAuth 路由)
     * - _next/static (静态文件)
     * - _next/image (图片优化)
     * - favicon.ico
     */
    "/((?!api/auth|_next/static|_next/image|favicon.ico).*)",
  ],
}
