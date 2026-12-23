import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export default function ManualBillingPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/admin/billing">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">手动补单</h2>
          <p className="text-muted-foreground">
            给团队充值或延期订阅
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>手动补单</CardTitle>
          <CardDescription>功能开发中</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            此功能用于手动为团队充值 Token 或延长订阅时间，开发中。
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
