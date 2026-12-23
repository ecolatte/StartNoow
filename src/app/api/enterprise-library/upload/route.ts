import { NextRequest, NextResponse } from 'next/server'
import { uploadEnterpriseLibrarySourceAction } from '@/app/actions/enterprise-library'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const result = await uploadEnterpriseLibrarySourceAction(formData)

    if (!result.success) {
      return NextResponse.json({ success: false, message: result.message ?? '上传失败' }, { status: 400 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('[EnterpriseLibrary] Upload API error:', error)
    return NextResponse.json({ success: false, message: '上传失败' }, { status: 500 })
  }
}

