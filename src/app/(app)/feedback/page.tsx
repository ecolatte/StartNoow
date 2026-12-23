import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getConfig } from "@/lib/config"
import { FeedbackForm } from "./feedback-form"

export default async function FeedbackPage() {
  const session = await auth()

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/feedback")
  }

  const [user, supportEmail] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        email: true,
        defaultWorkspace: {
          select: {
            id: true,
            name: true,
            displayName: true,
          },
        },
      },
    }),
    getConfig("general.support_email", "support@startnoow.com"),
  ])

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 md:px-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">提交反馈</h1>
        <p className="text-sm text-muted-foreground">
          告诉我们你遇到的问题、建议的功能，或任何影响使用体验的细节。
        </p>
      </div>

      <FeedbackForm
        initialContactEmail={user?.email || session.user.email || ""}
        defaultWorkspace={
          user?.defaultWorkspace
            ? {
                id: user.defaultWorkspace.id,
                name: user.defaultWorkspace.displayName || user.defaultWorkspace.name,
              }
            : null
        }
        supportEmail={supportEmail}
      />
    </div>
  )
}
