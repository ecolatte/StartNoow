"use client"

import * as React from "react"
import { X, Image, FileSpreadsheet, FileText, File, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { type ProcessedFile, type FileType, formatFileSize } from "@/lib/utils/file-utils"

// Icon 映射
const FILE_ICONS: Record<FileType, React.ElementType> = {
    image: Image,
    excel: FileSpreadsheet,
    csv: FileSpreadsheet,
    pdf: FileText,
    text: FileText,
    word: FileText,
    unknown: File,
}

// 颜色映射
const FILE_COLORS: Record<FileType, string> = {
    image: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    excel: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    csv: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    pdf: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    text: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    word: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    unknown: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400",
}

interface FileChipProps {
    file: ProcessedFile
    onRemove: (id: string) => void
    isProcessing?: boolean
}

export function FileChip({ file, onRemove, isProcessing }: FileChipProps) {
    const Icon = FILE_ICONS[file.type]
    const colorClass = FILE_COLORS[file.type]

    return (
        <div className={cn(
            "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs",
            "border border-border/40",
            colorClass
        )}>
            {isProcessing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
                <Icon className="h-3 w-3" />
            )}
            <span className="max-w-[120px] truncate font-medium">{file.name}</span>
            <span className="text-[10px] opacity-70">{formatFileSize(file.size)}</span>
            <button
                type="button"
                onClick={() => onRemove(file.id)}
                className="ml-0.5 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            >
                <X className="h-3 w-3" />
            </button>
        </div>
    )
}

interface FileChipsContainerProps {
    files: ProcessedFile[]
    onRemove: (id: string) => void
    processingIds?: string[]
}

export function FileChipsContainer({ files, onRemove, processingIds = [] }: FileChipsContainerProps) {
    if (files.length === 0) return null

    return (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2">
            {files.map(file => (
                <FileChip
                    key={file.id}
                    file={file}
                    onRemove={onRemove}
                    isProcessing={processingIds.includes(file.id)}
                />
            ))}
        </div>
    )
}
