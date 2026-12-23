"use client"

import Link from "next/link"
import { useState, type FormEvent } from "react"
import { ArrowLeft, Loader2, Mail, Send } from "lucide-react"
import { toast } from "sonner"
import { FEEDBACK_CATEGORIES } from "@/lib/feedback"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

interface FeedbackFormProps {
  initialContactEmail: string
  defaultWorkspace: {
    id: string
    name: string
  } | null
  supportEmail: string
}

const MAX_CONTENT_LENGTH = 2000

export function FeedbackForm({
  initialContactEmail,
  defaultWorkspace,
  supportEmail,
}: FeedbackFormProps) {
  const [category, setCategory] = useState("GENERAL")
  const [content, setContent] = useState("")
  const [contactEmail, setContactEmail] = useState(initialContactEmail)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittedId, setSubmittedId] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedContent = content.trim()
    if (trimmedContent.length < 10) {
      toast.error("反馈内容至少需要 10 个字符")
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          category,
          content: trimmedContent,
          contactEmail,
          workspaceId: defaultWorkspace?.id,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || "提交失败")
        return
      }

      setSubmittedId(data.feedback.id)
      setContent("")
      toast.success("反馈已提交，我们会尽快处理")
    } catch {
      toast.error("提交失败，请稍后重试")
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submittedId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>反馈已提交</CardTitle>
          <CardDescription>
            你的反馈已经进入后台处理队列，我们会尽快查看。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="rounded-lg border bg-muted/30 p-4">
            <div className="text-muted-foreground">反馈编号</div>
            <div className="mt-1 font-mono text-foreground">{submittedId}</div>
          </div>
          <p className="text-muted-foreground">
            如果问题紧急，也可以直接联系 {supportEmail}。
          </p>
        </CardContent>
        <CardFooter className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/dashboard">
              <ArrowLeft className="mr-2 h-4 w-4" />
              返回工作台
            </Link>
          </Button>
          <Button
            onClick={() => {
              setSubmittedId(null)
              setCategory("GENERAL")
            }}
          >
            再提一条
          </Button>
        </CardFooter>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild className="w-fit">
        <Link href="/dashboard">
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回工作台
        </Link>
      </Button>

      <Card>
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <CardTitle>反馈内容</CardTitle>
            <CardDescription>
              我们更需要可复现的问题描述、预期结果，以及你觉得最影响体验的地方。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="category">反馈类型</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="category">
                  <SelectValue placeholder="请选择反馈类型" />
                </SelectTrigger>
                <SelectContent>
                  {FEEDBACK_CATEGORIES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="content">反馈详情</Label>
                <span className="text-xs text-muted-foreground">
                  {content.length}/{MAX_CONTENT_LENGTH}
                </span>
              </div>
              <Textarea
                id="content"
                value={content}
                onChange={(event) => {
                  const nextValue = event.target.value
                  if (nextValue.length <= MAX_CONTENT_LENGTH) {
                    setContent(nextValue)
                  }
                }}
                placeholder="例如：在哪个页面、进行了什么操作、实际结果是什么、你期望的结果是什么。"
                className="min-h-40"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="contactEmail">联系邮箱</Label>
              <Input
                id="contactEmail"
                type="email"
                value={contactEmail}
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="用于必要时联系你补充信息"
              />
            </div>

            {defaultWorkspace ? (
              <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                <div className="font-medium">关联团队</div>
                <div className="mt-1 text-muted-foreground">{defaultWorkspace.name}</div>
              </div>
            ) : null}

            <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <Mail className="h-4 w-4" />
                其他联系渠道
              </div>
              <p className="mt-1">
                如果你不方便在这里详细描述，也可以发送邮件到 {supportEmail}。
              </p>
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              提交反馈
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
