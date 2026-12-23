import * as XLSX from 'xlsx'
import mammoth from 'mammoth'

// 支持的文件类型
export type FileType = 'image' | 'excel' | 'csv' | 'pdf' | 'text' | 'word' | 'unknown'

export interface ProcessedFile {
    id: string
    name: string
    type: FileType
    size: number
    // 图片: base64 data URL 或 OSS URL
    // Excel/CSV: JSON 字符串
    // PDF/Text: 纯文本内容
    content: string
    // 原始文件（用于上传）
    file: File
}

// 文件类型检测
export function detectFileType(file: File): FileType {
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    const mime = file.type.toLowerCase()

    if (mime.startsWith('image/')) return 'image'
    if (ext === 'xlsx' || ext === 'xls' || mime.includes('spreadsheet')) return 'excel'
    if (ext === 'csv' || mime === 'text/csv') return 'csv'
    if (ext === 'pdf' || mime === 'application/pdf') return 'pdf'
    if (ext === 'doc' || ext === 'docx' || mime.includes('msword') || mime.includes('wordprocessingml')) return 'word'
    if (mime.startsWith('text/') || ext === 'txt' || ext === 'md') return 'text'

    return 'unknown'
}

// 处理 Excel 文件
async function processExcel(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target?.result as ArrayBuffer)
                const workbook = XLSX.read(data, { type: 'array' })

                // 读取第一个 sheet
                const sheetName = workbook.SheetNames[0]
                const sheet = workbook.Sheets[sheetName]

                // 转换为 JSON
                const jsonData = XLSX.utils.sheet_to_json(sheet)

                // 转换为字符串，限制长度
                let content = JSON.stringify(jsonData, null, 2)
                if (content.length > 5000) {
                    content = content.substring(0, 5000) + '\n... (数据已截断，共 ' + jsonData.length + ' 行)'
                }

                resolve(content)
            } catch (err) {
                reject(err)
            }
        }
        reader.onerror = reject
        reader.readAsArrayBuffer(file)
    })
}

// 处理 CSV 文件
async function processCSV(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (e) => {
            try {
                const text = e.target?.result as string
                const workbook = XLSX.read(text, { type: 'string' })
                const sheetName = workbook.SheetNames[0]
                const sheet = workbook.Sheets[sheetName]
                const jsonData = XLSX.utils.sheet_to_json(sheet)

                let content = JSON.stringify(jsonData, null, 2)
                if (content.length > 5000) {
                    content = content.substring(0, 5000) + '\n... (数据已截断，共 ' + jsonData.length + ' 行)'
                }

                resolve(content)
            } catch (err) {
                reject(err)
            }
        }
        reader.onerror = reject
        reader.readAsText(file)
    })
}

// 处理图片文件 - 转为 base64
async function processImage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (e) => {
            resolve(e.target?.result as string)
        }
        reader.onerror = reject
        reader.readAsDataURL(file)
    })
}

// 处理 Word 文件
async function processWord(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = async (e) => {
            try {
                const arrayBuffer = e.target?.result as ArrayBuffer
                const result = await mammoth.extractRawText({ arrayBuffer })
                let content = result.value
                
                // 限制长度
                if (content.length > 10000) {
                    content = content.substring(0, 10000) + '\n... (内容已截断)'
                }
                
                resolve(content)
            } catch (err) {
                // 如果 mammoth 解析失败（可能是旧版 .doc 文件），返回提示
                console.error('Word parsing error:', err)
                resolve('[Word 文件解析失败，请尝试转换为 .docx 格式]')
            }
        }
        reader.onerror = reject
        reader.readAsArrayBuffer(file)
    })
}

// 处理文本文件
async function processText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = (e) => {
            let content = e.target?.result as string
            if (content.length > 5000) {
                content = content.substring(0, 5000) + '\n... (内容已截断)'
            }
            resolve(content)
        }
        reader.onerror = reject
        reader.readAsText(file)
    })
}

// 主处理函数
export async function processFile(file: File): Promise<ProcessedFile> {
    const type = detectFileType(file)
    const id = `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

    let content = ''

    switch (type) {
        case 'image':
            content = await processImage(file)
            break
        case 'excel':
            content = await processExcel(file)
            break
        case 'csv':
            content = await processCSV(file)
            break
        case 'text':
            content = await processText(file)
            break
        case 'word':
            content = await processWord(file)
            break
        case 'pdf':
            content = '[PDF 文件暂不支持解析，请复制文本内容]'
            break
        default:
            content = '[不支持的文件格式]'
    }

    return {
        id,
        name: file.name,
        type,
        size: file.size,
        content,
        file,
    }
}

// 格式化文件大小
export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

// 获取文件图标名称
export function getFileIcon(type: FileType): string {
    switch (type) {
        case 'image': return 'Image'
        case 'excel': return 'FileSpreadsheet'
        case 'csv': return 'FileSpreadsheet'
        case 'pdf': return 'FileText'
        case 'text': return 'FileText'
        case 'word': return 'FileText'
        default: return 'File'
    }
}
