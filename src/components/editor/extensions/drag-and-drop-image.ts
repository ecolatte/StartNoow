import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { uploadImage } from '@/app/actions/image'

const IMAGE_URL_PATTERN = /\.(avif|bmp|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i

function isImageFile(file: File | null | undefined): file is File {
    return Boolean(file?.type?.startsWith('image/'))
}

function getDroppedImageFiles(dataTransfer: DataTransfer) {
    return Array.from(dataTransfer.files).filter(isImageFile)
}

function isImageUrl(value: string | null | undefined) {
    if (!value) {
        return false
    }

    const trimmed = value.trim()

    return trimmed.startsWith('data:image/') || IMAGE_URL_PATTERN.test(trimmed)
}

function extractImageUrlFromDataTransfer(dataTransfer: DataTransfer) {
    const html = dataTransfer.getData('text/html')

    if (html) {
        const parsed = new DOMParser().parseFromString(html, 'text/html')
        const src = parsed.querySelector('img[src]')?.getAttribute('src')?.trim()

        if (src) {
            return src
        }
    }

    const uriList = dataTransfer
        .getData('text/uri-list')
        .split('\n')
        .map(entry => entry.trim())
        .find(entry => entry && !entry.startsWith('#'))

    if (isImageUrl(uriList)) {
        return uriList
    }

    const plainText = dataTransfer.getData('text/plain').trim()

    return isImageUrl(plainText) ? plainText : null
}

function isImageTransfer(dataTransfer: DataTransfer | null | undefined) {
    if (!dataTransfer) {
        return false
    }

    return getDroppedImageFiles(dataTransfer).length > 0 || Boolean(extractImageUrlFromDataTransfer(dataTransfer))
}

function getDropPosition(view: EditorView, event: DragEvent | ClipboardEvent) {
    if ('clientX' in event && 'clientY' in event) {
        const coordinates = view.posAtCoords({ left: event.clientX, top: event.clientY })
        if (coordinates) {
            return coordinates.pos
        }
    }

    return view.state.selection.from
}

function insertImageNode(view: EditorView, src: string, pos: number) {
    const { schema, doc } = view.state
    const node = schema.nodes.image.create({ src })
    const safePos = Math.max(0, Math.min(pos, doc.content.size))
    const transaction = view.state.tr.insert(safePos, node).scrollIntoView()

    view.dispatch(transaction)

    return safePos + node.nodeSize
}

export const DragAndDropImage = Extension.create({
    name: 'dragAndDropImage',

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: new PluginKey('dragAndDropImage'),
                props: {
                    handleDOMEvents: {
                        dragover: (_, event) => {
                            if (isImageTransfer(event.dataTransfer)) {
                                event.preventDefault()
                            }

                            return false
                        },
                    },
                    handleDrop: (view, event, _slice, moved) => {
                        void _slice

                        if (moved || !event.dataTransfer || !isImageTransfer(event.dataTransfer)) {
                            return false
                        }

                        event.preventDefault()

                        const droppedFiles = getDroppedImageFiles(event.dataTransfer)
                        const dropPos = getDropPosition(view, event)

                        if (droppedFiles.length > 0) {
                            void (async () => {
                                let insertPos = dropPos

                                for (const file of droppedFiles) {
                                    const formData = new FormData()
                                    formData.append('file', file)

                                    const res = await uploadImage(formData)

                                    if (res.success && res.url) {
                                        insertPos = insertImageNode(view, res.url, insertPos)
                                    } else {
                                        console.error('Image upload failed:', res.error)
                                    }
                                }
                            })()

                            return true
                        }

                        const droppedImageUrl = extractImageUrlFromDataTransfer(event.dataTransfer)

                        if (droppedImageUrl) {
                            insertImageNode(view, droppedImageUrl, dropPos)
                            return true
                        }

                        return false
                    },
                    handlePaste: (view, event, _slice) => {
                        void _slice

                        const items = event.clipboardData?.items

                        if (!items) {
                            return false
                        }

                        for (let i = 0; i < items.length; i++) {
                            if (items[i].type.indexOf('image') === 0) {
                                const file = items[i].getAsFile()

                                if (file) {
                                    const formData = new FormData()
                                    formData.append('file', file)

                                    uploadImage(formData).then((res) => {
                                        if (res.success && res.url) {
                                            const insertPos = getDropPosition(view, event)
                                            insertImageNode(view, res.url, insertPos)
                                        }
                                    })

                                    return true
                                }
                            }
                        }

                        return false
                    }
                },
            }),
        ]
    },
})
