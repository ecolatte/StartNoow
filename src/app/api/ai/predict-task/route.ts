/**
 * Task Prediction API
 * 任务属性预测 API - 基于用户历史行为预测任务属性
 */

import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { getSmartScheduler } from '@/lib/ai/intelligence'
import type { TaskContext } from '@/lib/ai/intelligence/types'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: '请先登录' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const {
      title,
      description,
      projectId,
      projectName,
      workspaceId,
    } = body

    if (!title) {
      return NextResponse.json(
        { error: '任务标题不能为空' },
        { status: 400 }
      )
    }

    if (!workspaceId) {
      return NextResponse.json(
        { error: '团队 ID 不能为空' },
        { status: 400 }
      )
    }

    const scheduler = getSmartScheduler()

    const context: TaskContext = {
      title,
      description,
      projectId,
      projectName,
      creatorId: session.user.id,
      workspaceId,
    }

    const prediction = await scheduler.predictTaskAttributes(context)

    // 格式化返回结果
    const result: {
      success: boolean
      prediction: {
        priority?: { value: string; confidence: number }
        complexity?: { value: number; confidence: number }
        estimate?: { value: number; confidence: number; unit: string }
        suggestedDueDate?: { value: string; confidence: number }
        suggestedLabels?: { values: string[]; confidence: number }
      }
    } = {
      success: true,
      prediction: {},
    }

    if (prediction.priority) {
      result.prediction.priority = prediction.priority
    }

    if (prediction.complexity) {
      result.prediction.complexity = prediction.complexity
    }

    if (prediction.estimate) {
      result.prediction.estimate = {
        value: prediction.estimate.value,
        confidence: prediction.estimate.confidence,
        unit: 'hours',
      }
    }

    if (prediction.suggestedDueDate) {
      result.prediction.suggestedDueDate = {
        value: prediction.suggestedDueDate.value.toISOString(),
        confidence: prediction.suggestedDueDate.confidence,
      }
    }

    if (prediction.suggestedLabels) {
      result.prediction.suggestedLabels = prediction.suggestedLabels
    }

    console.log('[Predict Task API] Prediction result:', {
      title,
      prediction: result.prediction,
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('[Predict Task API] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '预测失败' },
      { status: 500 }
    )
  }
}
