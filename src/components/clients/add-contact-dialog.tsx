'use client'

import * as React from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { addContact, updateContact, type ClientContact } from '@/app/actions/client'

interface AddContactDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    clientId: string
    contact?: ClientContact | null
    onSuccess: () => void
}

export function AddContactDialog({
    open,
    onOpenChange,
    clientId,
    contact,
    onSuccess,
}: AddContactDialogProps) {
    const [loading, setLoading] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)

    const [name, setName] = React.useState('')
    const [role, setRole] = React.useState('')
    const [phone, setPhone] = React.useState('')
    const [email, setEmail] = React.useState('')
    const [isPrimary, setIsPrimary] = React.useState(false)

    // Pre-fill form when contact changes or dialog opens
    React.useEffect(() => {
        if (open && contact) {
            setName(contact.name)
            setRole(contact.role || '')
            setPhone(contact.phone || '')
            setEmail(contact.email || '')
            setIsPrimary(contact.isPrimary)
            setError(null)
        } else if (open && !contact) {
            resetForm()
        }
    }, [open, contact])

    const resetForm = () => {
        setName('')
        setRole('')
        setPhone('')
        setEmail('')
        setIsPrimary(false)
        setError(null)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!name.trim()) return

        setLoading(true)
        setError(null)

        try {
            let result;

            if (contact) {
                // Update existing contact
                result = await updateContact(contact.id, {
                    name: name.trim(),
                    role: role.trim() || undefined,
                    phone: phone.trim() || undefined,
                    email: email.trim() || undefined,
                    isPrimary,
                })
            } else {
                // Add new contact
                result = await addContact(clientId, {
                    name: name.trim(),
                    role: role.trim() || undefined,
                    phone: phone.trim() || undefined,
                    email: email.trim() || undefined,
                    isPrimary,
                    note: '', // Ensure note is handled if added to form, currently defaulting empty
                })
            }

            if (result.success) {
                if (!contact) resetForm() // Only reset if adding
                onSuccess()
            } else {
                setError(result.message)
            }
        } catch (err) {
            setError(contact ? '更新联系人失败' : '添加联系人失败')
        } finally {
            setLoading(false)
        }
    }

    const isEditing = !!contact

    return (
        <Dialog open={open} onOpenChange={(v) => {
            if (!v && !contact) resetForm()
            onOpenChange(v)
        }}>
            <DialogContent className="sm:max-w-[400px]">
                <DialogHeader>
                    <DialogTitle>{isEditing ? '编辑联系人' : '添加联系人'}</DialogTitle>
                    <DialogDescription>
                        {isEditing ? '修改联系人信息。' : '为客户添加新的联系人信息。'}
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <Label htmlFor="contact-name">姓名 *</Label>
                        <Input
                            id="contact-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="联系人姓名"
                            required
                        />
                    </div>
                    <div>
                        <Label htmlFor="contact-role">职位</Label>
                        <Input
                            id="contact-role"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="如：采购经理"
                        />
                    </div>
                    <div>
                        <Label htmlFor="contact-phone">电话</Label>
                        <Input
                            id="contact-phone"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="联系电话"
                        />
                    </div>
                    <div>
                        <Label htmlFor="contact-email">邮箱</Label>
                        <Input
                            id="contact-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="电子邮箱"
                        />
                    </div>
                    <div className="flex items-center space-x-2">
                        <Checkbox
                            id="contact-primary"
                            checked={isPrimary}
                            onCheckedChange={(checked) => setIsPrimary(checked === true)}
                        />
                        <Label htmlFor="contact-primary" className="text-sm font-normal">
                            设为主要联系人
                        </Label>
                    </div>

                    {error && (
                        <div className="text-sm text-red-500 bg-red-50 dark:bg-red-950/20 p-2 rounded">
                            {error}
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            取消
                        </Button>
                        <Button type="submit" disabled={loading || !name.trim()}>
                            {loading ? '提交中...' : (isEditing ? '保存' : '添加')}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
