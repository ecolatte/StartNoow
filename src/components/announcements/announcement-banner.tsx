"use client"

import { useState, useEffect } from "react"
import { X, Bell, AlertTriangle, Wrench, Sparkles, Gift } from "lucide-react"
import { Button } from "@/components/ui/button"
import { scheduleAfterFirstPaint } from "@/lib/startup-performance"

interface Announcement {
  id: string
  title: string
  content: string
  type: string
  isPinned: boolean
  isRead: boolean
  createdAt: string
}

const TYPE_CONFIG: Record<string, { icon: React.ElementType; bgColor: string; textColor: string }> = {
  INFO: { icon: Bell, bgColor: "bg-blue-500/10", textColor: "text-blue-600" },
  WARNING: { icon: AlertTriangle, bgColor: "bg-yellow-500/10", textColor: "text-yellow-600" },
  MAINTENANCE: { icon: Wrench, bgColor: "bg-red-500/10", textColor: "text-red-600" },
  UPDATE: { icon: Sparkles, bgColor: "bg-green-500/10", textColor: "text-green-600" },
  PROMOTION: { icon: Gift, bgColor: "bg-purple-500/10", textColor: "text-purple-600" },
}

export function AnnouncementBanner() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  useEffect(() => {
    const fetchAnnouncements = async () => {
      try {
        const res = await fetch("/api/announcements")
        if (res.ok) {
          const data = await res.json()
          // 只显示未读的公告
          const unread = (data.announcements || []).filter((a: Announcement) => !a.isRead)
          setAnnouncements(unread)
        }
      } catch {
        // 忽略错误
      }
    }
    return scheduleAfterFirstPaint(fetchAnnouncements, { delayMs: 1500, timeoutMs: 5000 })
  }, [])

  const handleDismiss = async (announcement: Announcement) => {
    // 标记为已读
    try {
      await fetch("/api/announcements/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ announcementId: announcement.id }),
      })
    } catch {
      // 忽略错误
    }

    // 从列表中移除
    setDismissed((prev) => new Set([...prev, announcement.id]))
    
    // 如果当前显示的被关闭，切换到下一个
    if (currentIndex >= announcements.length - 1) {
      setCurrentIndex(Math.max(0, currentIndex - 1))
    }
  }

  // 过滤已关闭的公告
  const visibleAnnouncements = announcements.filter((a) => !dismissed.has(a.id))

  if (visibleAnnouncements.length === 0) {
    return null
  }

  const current = visibleAnnouncements[currentIndex] || visibleAnnouncements[0]
  const config = TYPE_CONFIG[current.type] || TYPE_CONFIG.INFO
  const Icon = config.icon

  return (
    <div className={`${config.bgColor} border-b`}>
      <div className="container mx-auto px-4 py-2">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Icon className={`h-4 w-4 shrink-0 ${config.textColor}`} />
            <div className="flex items-center gap-2 min-w-0">
              <span className={`font-medium ${config.textColor}`}>{current.title}</span>
              <span className="text-sm text-muted-foreground truncate">{current.content}</span>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            {visibleAnnouncements.length > 1 && (
              <span className="text-xs text-muted-foreground">
                {currentIndex + 1}/{visibleAnnouncements.length}
              </span>
            )}
            {visibleAnnouncements.length > 1 && (
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2"
                  onClick={() => setCurrentIndex((prev) => (prev > 0 ? prev - 1 : visibleAnnouncements.length - 1))}
                >
                  ←
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2"
                  onClick={() => setCurrentIndex((prev) => (prev < visibleAnnouncements.length - 1 ? prev + 1 : 0))}
                >
                  →
                </Button>
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => handleDismiss(current)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
