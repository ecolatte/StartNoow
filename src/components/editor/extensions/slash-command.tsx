'use client'

import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { SuggestionOptions } from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import tippy, { Instance as TippyInstance } from 'tippy.js'
import { CommandList, CommandListRef } from './command-list'
import { generateImageAction, uploadImage } from '@/app/actions/image'
import { TextQuote } from 'lucide-react'
import { toast } from 'sonner'

export interface CommandItem {
    title: string
    description: string
    icon: any
    category: string
    shortcut?: string
    command: (props: { editor: any; range: any }) => void
}

interface SuggestionItemsOptions {
    query: string
    enableImageGeneration?: boolean
}

// 定义所有可用的斜杠命令
export const getSuggestionItems = ({ query, enableImageGeneration = true }: SuggestionItemsOptions): CommandItem[] => {
    const items: CommandItem[] = [
        {
            title: 'AI 续写',
            description: '让 AI 继续写作',
            icon: '✨',
            category: 'AI 助手',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).run()
                const event = new CustomEvent('ai-continue', { detail: { editor } })
                window.dispatchEvent(event)
            },
        },
        {
            title: '文本',
            description: '普通文本',
            icon: 'T',
            category: '基础区块',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).setParagraph().run()
            },
        },
        {
            title: '标题 1',
            description: '大标题',
            icon: 'H1',
            category: '基础区块',
            shortcut: '#',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).setNode('heading', { level: 1 }).run()
            },
        },
        {
            title: '标题 2',
            description: '中标题',
            icon: 'H2',
            category: '基础区块',
            shortcut: '##',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).setNode('heading', { level: 2 }).run()
            },
        },
        {
            title: '标题 3',
            description: '小标题',
            icon: 'H3',
            category: '基础区块',
            shortcut: '###',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).setNode('heading', { level: 3 }).run()
            },
        },
        {
            title: '无序列表',
            description: '创建无序列表',
            icon: '•',
            category: '列表',
            shortcut: '-',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).toggleBulletList().run()
            },
        },
        {
            title: '有序列表',
            description: '创建有序列表',
            icon: '1.',
            category: '列表',
            shortcut: '1.',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).toggleOrderedList().run()
            },
        },
        {
            title: '引用',
            description: '插入引用块',
            icon: <TextQuote className="h-4 w-4" />,
            category: '基础区块',
            shortcut: '|',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).toggleBlockquote().run()
            },
        },
        {
            title: '分割线',
            description: '插入水平分割线',
            icon: '—',
            category: '基础区块',
            shortcut: '---',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).setHorizontalRule().run()
            },
        },
        {
            title: '代码块',
            description: '插入代码块',
            icon: '</>',
            category: '基础区块',
            shortcut: '```',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).toggleCodeBlock().run()
            },
        },
        {
            title: '表格',
            description: '插入 3x3 表格',
            icon: '⊞',
            category: '基础区块',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            },
        },
        {
            title: '图片',
            description: '从本地上传图片',
            icon: '🖼️',
            category: '基础区块',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).run()

                // create file input
                const input = document.createElement('input')
                input.type = 'file'
                input.accept = 'image/*'
                input.onchange = async () => {
                    if (input.files?.length) {
                        const file = input.files[0]
                        const formData = new FormData()
                        formData.append('file', file)

                        const res = await uploadImage(formData)
                        if (res.success && res.url) {
                            editor.chain().focus().setImage({ src: res.url }).run()
                        } else {
                            toast.error('图片上传失败')
                        }
                    }
                }
                input.click()
            },
        },
        {
            title: '删除表格',
            description: '删除当前表格',
            icon: '🗑️',
            category: '表格操作',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).deleteTable().run()
            },
        },
        {
            title: '添加行',
            description: '在下方添加一行',
            icon: '➕',
            category: '表格操作',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).addRowAfter().run()
            },
        },
        {
            title: '添加列',
            description: '在右侧添加一列',
            icon: '➕',
            category: '表格操作',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).addColumnAfter().run()
            },
        },
        {
            title: '删除行',
            description: '删除当前行',
            icon: '➖',
            category: '表格操作',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).deleteRow().run()
            },
        },
        {
            title: '删除列',
            description: '删除当前列',
            icon: '➖',
            category: '表格操作',
            command: ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).deleteColumn().run()
            },
        },
    ]

    if (enableImageGeneration) {
        items.splice(1, 0, {
            title: 'AI 生成图片',
            description: '描述并生成图片',
            icon: '🎨',
            category: 'AI 助手',
            command: async ({ editor, range }) => {
                editor.chain().focus().deleteRange(range).run()

                const prompt = window.prompt('请输入图片描述：')
                if (!prompt) return

                try {
                    const res = await generateImageAction({
                        prompt,
                        aspectRatio: '16:9',
                        style: 'photorealistic'
                    })

                    if (res.success && res.imageUrl) {
                        editor.chain().focus().setImage({ src: res.imageUrl }).run()
                    } else {
                        toast.error('生成失败: ' + res.error)
                    }
                } catch (e) {
                    console.error(e)
                    toast.error('生成出错')
                }
            },
        })
    }

    // 根据查询过滤
    if (query) {
        return items.filter(item =>
            item.title.toLowerCase().includes(query.toLowerCase()) ||
            item.description.toLowerCase().includes(query.toLowerCase())
        )
    }

    return items
}

// Suggestion 渲染配置
export const suggestionRender = (): Partial<SuggestionOptions['render']> => {
    let component: ReactRenderer<CommandListRef> | null = null
    let popup: TippyInstance[] | null = null

    return {
        onStart: (props: any) => {
            component = new ReactRenderer(CommandList, {
                props,
                editor: props.editor,
            })

            if (!props.clientRect) return

            popup = tippy('body', {
                getReferenceClientRect: props.clientRect as () => DOMRect,
                appendTo: () => document.body,
                content: component.element,
                showOnCreate: true,
                interactive: true,
                trigger: 'manual',
                placement: 'bottom-start',
                animation: 'shift-away',
                theme: 'slash-command',
            })
        },

        onUpdate: (props: any) => {
            component?.updateProps(props)

            if (!props.clientRect) return

            popup?.[0]?.setProps({
                getReferenceClientRect: props.clientRect as () => DOMRect,
            })
        },

        onKeyDown: (props: any) => {
            if (props.event.key === 'Escape') {
                popup?.[0]?.hide()
                return true
            }

            return component?.ref?.onKeyDown(props) ?? false
        },

        onExit: () => {
            popup?.[0]?.destroy()
            component?.destroy()
        },
    }
}

// Slash Command 扩展
export const SlashCommand = Extension.create({
    name: 'slashCommand',

    addOptions() {
        return {
            enableImageGeneration: true,
            suggestion: {
                char: '/',
                decorationTag: 'span',
                decorationClass: 'slash-command-trigger',
                command: ({ editor, range, props }: { editor: any; range: any; props: CommandItem }) => {
                    props.command({ editor, range })
                },
            } as Partial<SuggestionOptions>,
        }
    },

    addProseMirrorPlugins() {
        const suggestionItems = ({ query }: { query: string }) =>
            getSuggestionItems({ query, enableImageGeneration: this.options.enableImageGeneration })

        return [
            Suggestion({
                editor: this.editor,
                ...this.options.suggestion,
                char: '/', // 明确指定
                items: suggestionItems,
                render: suggestionRender,
            }),
            Suggestion({
                editor: this.editor,
                ...this.options.suggestion,
                char: '、', // 中文顿号支持
                decorationClass: 'slash-command-trigger slash-command-trigger-chinese',
                items: suggestionItems,
                render: suggestionRender,
                pluginKey: new PluginKey('slashCommandChinese'), // 需要不同的 key
            }),
        ]
    },
})
