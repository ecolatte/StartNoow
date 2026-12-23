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

export default function OrdersPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/admin/billing">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">订单列表</h2>
          <p className="text-muted-foreground">
            查看所有支付流水和订单记录
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>订单记录</CardTitle>
          <CardDescription>暂无订单数据</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            支付功能开发中，订单记录将在此显示。
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
