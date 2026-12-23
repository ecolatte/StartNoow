import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())
const putObjectMock = vi.hoisted(() => vi.fn())
const bizLicenseOCRMock = vi.hoisted(() => vi.fn())
const renderMock = vi.hoisted(() => vi.fn())
const getDocumentMock = vi.hoisted(() => vi.fn())
const createCanvasMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => {
  const workspaceEnterpriseVerification = {
    create: vi.fn(),
  }
  const workspace = {
    findUnique: vi.fn(),
    update: vi.fn(),
  }
  type TransactionClient = {
    workspaceEnterpriseVerification: typeof workspaceEnterpriseVerification
    workspace: typeof workspace
  }

  return {
    workspaceMember: {
      findFirst: vi.fn(),
    },
    workspaceEnterpriseVerification,
    workspace,
    $transaction: vi.fn(async (callback: (tx: TransactionClient) => unknown) => callback({
      workspaceEnterpriseVerification,
      workspace,
    })),
  }
})

vi.mock('@/auth', () => ({
  auth: authMock,
}))

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('tencentcloud-sdk-nodejs', () => ({
  ocr: {
    v20181119: {
      Client: vi.fn(function MockTencentOcrClient(this: { BizLicenseOCR: typeof bizLicenseOCRMock }) {
        this.BizLicenseOCR = bizLicenseOCRMock
      }),
    },
  },
}))

vi.mock('cos-nodejs-sdk-v5', () => ({
  default: vi.fn(function MockCosClient(this: { putObject: typeof putObjectMock }) {
    this.putObject = putObjectMock
  }),
}))

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument: getDocumentMock,
}))

vi.mock('@napi-rs/canvas', () => ({
  createCanvas: createCanvasMock,
}))

import {
  submitWorkspaceEnterpriseVerificationObjection,
  verifyWorkspaceEnterprise,
} from '../enterprise-verification'

function makeFormData() {
  const formData = new FormData()
  formData.append('license', new File(['license-image'], 'license.jpg', { type: 'image/jpeg' }))
  return formData
}

function makePdfFormData() {
  const formData = new FormData()
  formData.append('license', new File(['license-pdf'], 'license.pdf', { type: 'application/pdf' }))
  return formData
}

describe('enterprise verification actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.TENCENT_SECRET_ID = 'secret-id'
    process.env.TENCENT_SECRET_KEY = 'secret-key'
    process.env.TENCENT_COS_BUCKET = 'bucket'
    process.env.TENCENT_COS_REGION = 'ap-shanghai'

    authMock.mockResolvedValue({ user: { id: 'user_1' } })
    prismaMock.workspaceMember.findFirst.mockResolvedValue({ id: 'member_1' })
    putObjectMock.mockImplementation((_params: unknown, callback: (err?: unknown) => void) => callback())
    renderMock.mockReturnValue({ promise: Promise.resolve() })
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: vi.fn().mockResolvedValue({
          getViewport: vi.fn().mockReturnValue({ width: 200, height: 100 }),
          render: renderMock,
        }),
      }),
    })
    createCanvasMock.mockReturnValue({
      getContext: vi.fn().mockReturnValue({}),
      encode: vi.fn().mockResolvedValue(Buffer.from('rendered-png')),
    })
  })

  it('rejects non-owner enterprise verification', async () => {
    prismaMock.workspaceMember.findFirst.mockResolvedValue(null)

    const result = await verifyWorkspaceEnterprise('workspace_1', makeFormData())

    expect(result).toEqual({
      success: false,
      message: '仅团队所有者可以进行企业认证',
    })
    expect(bizLicenseOCRMock).not.toHaveBeenCalled()
  })

  it('fails when OCR does not return a name and tax ID', async () => {
    bizLicenseOCRMock.mockResolvedValue({ Name: '测试有限公司' })

    const result = await verifyWorkspaceEnterprise('workspace_1', makeFormData())

    expect(result.success).toBe(false)
    expect(result.message).toContain('未识别到完整')
    expect(prismaMock.workspaceEnterpriseVerification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'DISPUTED',
        licenseFileUrl: expect.stringContaining('/enterprise-verifications/'),
        ocrName: '测试有限公司',
        ocrTaxId: null,
      }),
    }))
  })

  it('stores OCR result and updates workspace after successful verification', async () => {
    const updatedWorkspace = {
      id: 'workspace_1',
      displayName: '测试有限公司',
      taxId: '91310000MA1K000000',
      enterpriseVerificationStatus: 'VERIFIED',
      enterpriseVerifiedAt: new Date('2026-05-11T00:00:00.000Z'),
    }
    bizLicenseOCRMock.mockResolvedValue({
      Name: '测试有限公司',
      RegNum: '91310000ma1k000000',
    })
    prismaMock.workspace.update.mockResolvedValue(updatedWorkspace)

    const result = await verifyWorkspaceEnterprise('workspace_1', makeFormData())

    expect(result.success).toBe(true)
    expect(prismaMock.workspaceEnterpriseVerification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        workspaceId: 'workspace_1',
        submittedById: 'user_1',
        ocrName: '测试有限公司',
        ocrTaxId: '91310000MA1K000000',
        status: 'VERIFIED',
      }),
    }))
    expect(prismaMock.workspace.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'workspace_1' },
      data: expect.objectContaining({
        displayName: '测试有限公司',
        taxId: '91310000MA1K000000',
        enterpriseVerificationStatus: 'VERIFIED',
      }),
    }))
    expect(result.workspace).toBe(updatedWorkspace)
    expect(revalidatePathMock).toHaveBeenCalledWith('/settings')
    expect(revalidatePathMock).toHaveBeenCalledWith('/dashboard')
  })

  it('hides low-level OCR errors from users', async () => {
    bizLicenseOCRMock.mockRejectedValue(new TypeError('Object.defineProperty called on non-object'))

    const result = await verifyWorkspaceEnterprise('workspace_1', makeFormData())

    expect(result).toEqual({
      success: false,
      message: '营业执照识别失败，请确认文件清晰完整后重试',
    })
  })

  it('renders PDF first page before OCR', async () => {
    const updatedWorkspace = {
      id: 'workspace_1',
      displayName: '测试有限公司',
      taxId: '91310000MA1K000000',
      enterpriseVerificationStatus: 'VERIFIED',
      enterpriseVerifiedAt: new Date('2026-05-11T00:00:00.000Z'),
    }
    bizLicenseOCRMock.mockResolvedValue({
      Name: '测试有限公司',
      RegNum: '91310000ma1k000000',
    })
    prismaMock.workspace.update.mockResolvedValue(updatedWorkspace)

    const result = await verifyWorkspaceEnterprise('workspace_1', makePdfFormData())

    expect(result.success).toBe(true)
    expect(getDocumentMock).toHaveBeenCalledWith(expect.objectContaining({
      disableWorker: true,
    }))
    expect(createCanvasMock).toHaveBeenCalledWith(200, 100)
    expect(bizLicenseOCRMock).toHaveBeenCalledWith({
      ImageBase64: Buffer.from('rendered-png').toString('base64'),
    })
    expect(prismaMock.workspaceEnterpriseVerification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        licenseFileKey: expect.stringContaining('.pdf'),
      }),
    }))
  })

  it('records an objection without clearing verified enterprise info', async () => {
    const existingWorkspace = {
      displayName: '测试有限公司',
      taxId: '91310000MA1K000000',
      enterpriseVerificationStatus: 'VERIFIED',
    }
    const updatedWorkspace = {
      id: 'workspace_1',
      displayName: '测试有限公司',
      taxId: '91310000MA1K000000',
      enterpriseVerificationStatus: 'DISPUTED',
      enterpriseVerifiedAt: new Date('2026-05-11T00:00:00.000Z'),
    }
    prismaMock.workspace.findUnique.mockResolvedValue(existingWorkspace)
    prismaMock.workspace.update.mockResolvedValue(updatedWorkspace)

    const result = await submitWorkspaceEnterpriseVerificationObjection('workspace_1', '识别结果有误')

    expect(result.success).toBe(true)
    expect(prismaMock.workspaceEnterpriseVerification.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'workspace_1',
        submittedById: 'user_1',
        licenseFileUrl: '',
        ocrName: '测试有限公司',
        ocrTaxId: '91310000MA1K000000',
        status: 'DISPUTED',
        objectionReason: '识别结果有误',
      },
    })
    expect(prismaMock.workspace.update).toHaveBeenCalledWith(expect.objectContaining({
      data: {
        enterpriseVerificationStatus: 'DISPUTED',
      },
    }))
    expect(result.workspace).toBe(updatedWorkspace)
  })
})
