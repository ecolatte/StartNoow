'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { type RightPanelContent as RightPanelContentType } from '@/stores/workbench-store'

// Lazy load artifact components
const ResearchReportViewer = React.lazy(() =>
    import('@/components/artifacts/research-report').then(m => ({ default: m.ResearchReportViewer }))
)
const LegalRiskReport = React.lazy(() =>
    import('@/components/artifacts/risk-report').then(m => ({ default: m.LegalRiskReport }))
)

// ============================================
// Loading Fallback
// ============================================

function LoadingFallback() {
    return (
        <div className="flex h-full items-center justify-center p-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
    )
}

// ============================================
// Document Outline Component
// ============================================

interface DocOutlineProps {
    data: {
        sections?: Array<{
            title?: string
            text?: string
            level: number
            children?: Array<{ title?: string; text?: string; level: number }>
        }>
        outline?: Array<{
            title?: string
            text?: string
            level: number
        }>
    }
}

function DocOutline({ data }: DocOutlineProps) {
    const sections = data.sections || data.outline || []

    if (sections.length === 0) {
        return (
            <div className="flex h-full items-center justify-center text-muted-foreground p-8">
                暂无大纲
            </div>
        )
    }

    return (
        <div className="p-4 space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground mb-3">文档大纲</h3>
            <nav className="space-y-1">
                {sections.map((section, index) => (
                    <div
                        key={index}
                        className="text-sm py-1 px-2 rounded-sm hover:bg-muted/50 cursor-pointer transition-colors"
                        style={{ paddingLeft: `${(section.level - 1) * 12 + 8}px` }}
                    >
                        {section.title || section.text || 'Untitled'}
                    </div>
                ))}
            </nav>
        </div>
    )
}

// ============================================
// Generic Artifact Viewer
// ============================================

interface GenericArtifactProps {
    type: string
    data: Record<string, any>
    title?: string
}

function GenericArtifact({ type, data, title }: GenericArtifactProps) {
    return (
        <div className="p-4 space-y-4">
            <div className="space-y-2">
                <h3 className="text-lg font-semibold">{title || 'Artifact'}</h3>
                <p className="text-sm text-muted-foreground">类型: {type}</p>
            </div>
            <pre className="bg-muted/50 rounded-lg p-4 text-xs overflow-auto max-h-[60vh]">
                {JSON.stringify(data, null, 2)}
            </pre>
        </div>
    )
}

// ============================================
// Right Panel Content
// ============================================

interface RightPanelContentProps {
    content: RightPanelContentType
}

export function RightPanelContent({ content }: RightPanelContentProps) {
    const { type, artifactType, data, title } = content

    return (
        <div className="h-full overflow-auto">
            <React.Suspense fallback={<LoadingFallback />}>
                {/* Document Outline */}
                {(type === 'doc_outline' || artifactType === 'doc_outline') && (
                    <DocOutline data={data || {}} />
                )}

                {/* Research Report */}
                {(type === 'research_report' || artifactType === 'research_report') && (
                    <ResearchReportViewer
                        content={data?.content || ''}
                        title={title || '研究报告'}
                    />
                )}

                {/* Risk Report */}
                {(type === 'risk_report' || artifactType === 'risk_report') && (
                    <LegalRiskReport
                        data={data?.reportData || { docId: '', score: 0, summary: '', risks: [] }}
                        title={title || '风险报告'}
                    />
                )}

                {type === 'artifact' && artifactType && !['research_report', 'risk_report', 'doc_outline'].includes(artifactType) && (
                    <GenericArtifact type={artifactType} data={data || {}} title={title} />
                )}

                {/* Helper Panel */}
                {type === 'helper' && (
                    <div className="p-4">
                        <h3 className="text-lg font-semibold mb-2">{title || '助手'}</h3>
                        {data?.message && (
                            <p className="text-muted-foreground">{data.message}</p>
                        )}
                    </div>
                )}
            </React.Suspense>
        </div>
    )
}

export default RightPanelContent
