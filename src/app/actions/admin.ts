"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

export async function checkIsSuperAdmin(): Promise<boolean> {
  const session = await auth()

  if (!session?.user?.id) {
    return false
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { systemRole: true },
    })

    return user?.systemRole === "SUPER_ADMIN"
  } catch (error) {
    console.error("Failed to check super admin status (Prisma Client mismatch? Try restarting server):", error)
    return false
  }
}
