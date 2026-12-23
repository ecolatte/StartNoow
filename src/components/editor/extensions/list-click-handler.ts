import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { emitOpenListMenu } from '@/lib/events'

export const ListClickHandler = Extension.create({
    name: 'listClickHandler',

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: new PluginKey('listClickHandler'),
                props: {
                    handleDOMEvents: {
                        click: (view, event) => {
                            const target = event.target as HTMLElement
                            const li = target.closest('li')

                            // 必须是 li 元素
                            if (!li) return false

                            // 必须是 ol 的子元素（有序列表）
                            const parent = li.parentElement
                            if (parent?.tagName !== 'OL') return false

                            // 检查点击位置是否在左侧 marker 区域
                            // 获取 li 的位置信息
                            const rect = li.getBoundingClientRect()

                            // 判断点击位置：
                            // 1. 必须在 li 的左侧区域（假设 marker 宽度约 30px）
                            // 2. 只有当直接点击 li 元素本身（而不是内部的 p 标签内容）且位置靠左时，才认为是点击了 marker
                            // 默认 prose 样式 marker 是在 li 的 padding 区域或 outside

                            // 如果 target 就是 li 本身，说明点击了 padding 区域（marker 所在）
                            // 如果 target 是 p 或其他内容，则不是点击 marker
                            const isClickOnContent = target !== li

                            // 修正：有时候点击 marker 可能会被识别为点击 li
                            // 我们可以通过鼠标位置来辅助判断
                            // marker 通常在 li 左侧，且列表项内容有 padding-left
                            // 如果点击位置距离 li 左边沿很近（例如小于 30px），且 target 是 li，则判定为 marker

                            // 在 Tailwind Typography 中，ul/ol > li 有 padding-left: 0.375em (6px) 和 marker area
                            // 但通常 list-style-position 是 outside，marker 在 li content box 外面
                            // 不过，如果 li 有 padding-left 用来容纳 marker（inside 模拟），或者 marker 是 absolute 定位的

                            // 简单逻辑：
                            // 如果点击的是 li 且 x 坐标在左侧一定范围内
                            if (target.tagName === 'LI') {
                                const clickX = event.clientX
                                const relativeX = clickX - rect.left

                                // 只有点击左侧 40px 范围内才触发（根据经验值）
                                if (relativeX < 40) {
                                    // 获取当前位置
                                    const pos = view.posAtDOM(li, 0)

                                    // 触发事件
                                    emitOpenListMenu({
                                        pos, // 这是 li 的其实位置
                                        dom: li,
                                        mouseX: event.clientX,
                                        mouseY: event.clientY
                                    })

                                    event.preventDefault()
                                    return true
                                }
                            }

                            return false
                        }
                    }
                }
            })
        ]
    }
})
