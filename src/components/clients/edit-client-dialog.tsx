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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { updateClient, type ClientDetails } from '@/app/actions/client'
import {
    COUNTRIES,
    CHINA_PROVINCES,
    CHINA_CITIES,
    formatRegion,
    parseRegion,
} from '@/lib/constants/client-options'

interface EditClientDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    client: ClientDetails
    onSuccess: () => void
}

export function EditClientDialog({
    open,
    onOpenChange,
    client,
    onSuccess,
}: EditClientDialogProps) {
    const [loading, setLoading] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)

    // 解析现有地区数据
    const parsedRegion = React.useMemo(() => parseRegion(client.region || ''), [client.region])

    // Basic info
    const [name, setName] = React.useState(client.name)
    // 地区选择
    const [country, setCountry] = React.useState(parsedRegion.country)
    const [province, setProvince] = React.useState(parsedRegion.province)
    const [city, setCity] = React.useState(parsedRegion.city)
    // 行业（手动填写）
    const [industry, setIndustry] = React.useState(client.industry || '')

    // Company contact information
    const [address, setAddress] = React.useState(client.address || '')
    const [phone, setPhone] = React.useState(client.phone || '')


    // 获取当前省份的城市列表
    const availableCities = React.useMemo(() => {
        if (country !== 'CN' || !province) return []
        return CHINA_CITIES[province] || []
    }, [country, province])

    // Reset form when client changes
    React.useEffect(() => {
        const parsed = parseRegion(client.region || '')
        setName(client.name)
        setCountry(parsed.country)
        setProvince(parsed.province)
        setCity(parsed.city)
        setIndustry(client.industry || '')
        setAddress(client.address || '')
        setPhone(client.phone || '')
    }, [client])

    // 当省份变化时，重置城市
    React.useEffect(() => {
        if (province !== parsedRegion.province) {
            setCity('')
        }
    }, [province, parsedRegion.province])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!name.trim()) return

        setLoading(true)
        setError(null)

        try {
            // 格式化地区
            const regionValue = formatRegion(country, province, city)

            const result = await updateClient(client.id, {
                name: name.trim(),
                region: regionValue || undefined,
                industry: industry.trim() || undefined,
                address: address.trim() || undefined,
                phone: phone.trim() || undefined,
            })

            if (result.success) {
                onSuccess()
            } else {
                setError(result.message)
            }
        } catch (err) {
            setError('更新客户失败')
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>编辑客户信息</DialogTitle>
                    <DialogDescription>
                        修改客户基本信息和联系方式。
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit}>
                    <Tabs defaultValue="basic" className="w-full">
                        <TabsList className="w-full">
                            <TabsTrigger value="basic" className="flex-1">基本信息</TabsTrigger>
                            <TabsTrigger value="billing" className="flex-1">联系方式</TabsTrigger>
                        </TabsList>

                        <TabsContent value="basic" className="space-y-4 mt-4">
                            <div>
                                <Label htmlFor="edit-name">客户名称 *</Label>
                                <Input
                                    id="edit-name"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    required
                                />
                            </div>
                            {/* 地区选择 */}
                            <div className="space-y-2">
                                <Label>地区</Label>
                                <div className="grid grid-cols-3 gap-2">
                                    <Select value={country} onValueChange={setCountry}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="国家" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {COUNTRIES.map((c) => (
                                                <SelectItem key={c.value} value={c.value}>
                                                    {c.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {country === 'CN' && (
                                        <>
                                            <Select value={province} onValueChange={setProvince}>
                                                <SelectTrigger>
                                                    <SelectValue placeholder="省/市" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {CHINA_PROVINCES.map((p) => (
                                                        <SelectItem key={p.value} value={p.value}>
                                                            {p.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <Select
                                                value={city}
                                                onValueChange={setCity}
                                                disabled={!province || availableCities.length === 0}
                                            >
                                                <SelectTrigger>
                                                    <SelectValue placeholder="城市" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableCities.map((c) => (
                                                        <SelectItem key={c.value} value={c.value}>
                                                            {c.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </>
                                    )}
                                </div>
                            </div>

                            {/* 行业（手动填写） */}
                            <div>
                                <Label htmlFor="edit-industry">行业</Label>
                                <Input
                                    id="edit-industry"
                                    value={industry}
                                    onChange={(e) => setIndustry(e.target.value)}
                                    placeholder="如：互联网、金融、制造业"
                                />
                            </div>
                        </TabsContent>

                        <TabsContent value="billing" className="space-y-4 mt-4">
                            <div>
                                <Label htmlFor="edit-address">注册地址</Label>
                                <Input
                                    id="edit-address"
                                    value={address}
                                    onChange={(e) => setAddress(e.target.value)}
                                    placeholder="公司注册地址"
                                />
                            </div>
                            <div>
                                <Label htmlFor="edit-phone">公司电话</Label>
                                <Input
                                    id="edit-phone"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    placeholder="公司联系电话"
                                />
                            </div>
                        </TabsContent>
                    </Tabs>

                    {error && (
                        <div className="text-sm text-red-500 bg-red-50 dark:bg-red-950/20 p-2 rounded mt-4">
                            {error}
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-4 mt-4 border-t">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            取消
                        </Button>
                        <Button type="submit" disabled={loading || !name.trim()}>
                            {loading ? '保存中...' : '保存'}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
