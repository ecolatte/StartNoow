import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"

export type AuditAction =
  | "LOGIN_AS"
  | "UPDATE_USER"
  | "BAN_USER"
  | "UNBAN_USER"
  | "FREEZE_TENANT"
  | "UNFREEZE_TENANT"
  | "UPDATE_CONFIG"
  | "CREATE_ANNOUNCEMENT"
  | "UPDATE_ANNOUNCEMENT"
  | "DELETE_ANNOUNCEMENT"
  | "UPDATE_FEEDBACK"
  | "UPDATE_PROMPT"

export type AuditTargetType = "USER" | "WORKSPACE" | "CONFIG" | "ANNOUNCEMENT" | "FEEDBACK" | "PROMPT"

interface CreateAuditLogParams {
  adminId: string
  action: AuditAction
  targetType: AuditTargetType
  targetId?: string
  details?: Record<string, unknown>
}

export async function createAuditLog({
  adminId,
  action,
  targetType,
  targetId,
  details,
}: CreateAuditLogParams) {
  const headersList = await headers()
  const ipAddress = headersList.get("x-forwarded-for") || headersList.get("x-real-ip") || "unknown"
  const userAgent = headersList.get("user-agent") || "unknown"

  return prisma.auditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId,
      details: (details || {}) as object,
      ipAddress,
      userAgent,
    },
  })
}

export async function getAuditLogs(options?: {
  adminId?: string
  targetType?: AuditTargetType
  targetId?: string
  limit?: number
  offset?: number
}) {
  const { adminId, targetType, targetId, limit = 50, offset = 0 } = options || {}

  return prisma.auditLog.findMany({
    where: {
      ...(adminId && { adminId }),
      ...(targetType && { targetType }),
      ...(targetId && { targetId }),
    },
    include: {
      admin: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    skip: offset,
  })
}
