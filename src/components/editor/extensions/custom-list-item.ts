import ListItem from '@tiptap/extension-list-item'

export const CustomListItem = ListItem.extend({
    addAttributes() {
        return {
            restartNumbering: {
                default: false,
                parseHTML: element => element.hasAttribute('data-restart-numbering') ? element.getAttribute('data-restart-numbering') === 'true' : false,
                renderHTML: attributes => {
                    if (!attributes.restartNumbering) {
                        return {}
                    }
                    return {
                        'data-restart-numbering': 'true',
                    }
                },
            },
        }
    },
})
