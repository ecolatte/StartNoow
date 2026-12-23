import type {
  EmbeddingStatus,
  KnowledgeIndexStatus,
  KnowledgeParseStatus,
  KnowledgeSourceType,
  KnowledgeSummaryStatus,
  SensitivityLevel,
  EnterpriseAssetCandidateStatus,
} from '@prisma/client'

export interface EnterpriseLibraryPermissions {
  canCreate: boolean
  canRead: boolean
  canUpdate: boolean
  canDelete: boolean
  canManage: boolean
}

export interface EnterpriseLibraryActionResult<T = void> {
  success: boolean
  message?: string
  error?: string
  data?: T
}

export interface EnterpriseLibraryListFilters {
  query?: string
  sourceType?: KnowledgeSourceType | 'ALL'
  sensitivityLevel?: SensitivityLevel | 'ALL'
  parseStatus?: KnowledgeParseStatus | 'ALL'
  agentType?: string | 'ALL'
  fileExt?: string | 'ALL'
}

export interface EnterpriseLibraryListItem {
  id: string
  projectId: string | null
  project: {
    id: string
    name: string
    color: string | null
  } | null
  title: string
  description: string | null
  sourceType: KnowledgeSourceType
  sensitivityLevel: SensitivityLevel
  allowedAgentTypes: string[]
  deniedAgentTypes: string[]
  canUseForExternalResponse: boolean
  requireHumanApproval: boolean
  tags: string[]
  parseStatus: KnowledgeParseStatus
  summaryStatus: KnowledgeSummaryStatus
  indexStatus: KnowledgeIndexStatus
  chunkCount: number
  updatedAt: Date
  createdAt: Date
  file: {
    id: string
    originalName: string
    filename: string
    fileExt: string
    mimeType: string
    fileSize: number
    storageUrl: string | null
    status: string
    uploadedAt: Date
    uploadedByName: string | null
  }
}

export interface EnterpriseLibraryChunkPreview {
  id: string
  chunkIndex: number
  content: string
  sectionTitle: string | null
  pageNumber: number | null
  sheetName: string | null
  slideNumber: number | null
  tokenCount: number | null
  embeddingStatus: EmbeddingStatus
}

export interface EnterpriseLibraryActivityItem {
  id: string
  workspaceId: string
  sourceId: string | null
  fileObjectId: string | null
  userId: string
  action: string
  field: string | null
  oldValue: string | null
  newValue: string | null
  metadata: Record<string, unknown> | null
  createdAt: Date
  user: {
    id: string
    name: string | null
    avatarUrl: string | null
  } | null
}

export interface EnterpriseLibraryDetail extends EnterpriseLibraryListItem {
  extractedText: string | null
  summary: string | null
  tokenCount: number | null
  lastError: string | null
  lastProcessedAt: Date | null
  chunks: EnterpriseLibraryChunkPreview[]
  assetCandidates: EnterpriseAssetCandidateItem[]
}

export interface EnterpriseAssetCandidateItem {
  id: string
  sourceId: string | null
  sourceChunkIds: string[]
  assetType: string
  title: string
  content: string
  structuredData: Record<string, unknown> | null
  suggestedSensitivityLevel: SensitivityLevel
  suggestedAllowedAgentTypes: string[]
  confidence: number
  importance: number
  evidence: Record<string, unknown> | null
  status: EnterpriseAssetCandidateStatus
  createdAt: Date
  updatedAt: Date
}

export interface ParsedKnowledgeDocument {
  text: string
  sections: ParsedKnowledgeSection[]
  metadata?: Record<string, unknown>
}

export interface ParsedKnowledgeSection {
  content: string
  sectionTitle?: string
  pageNumber?: number
  sheetName?: string
  slideNumber?: number
  metadata?: Record<string, unknown>
}

export interface KnowledgeChunkInput {
  content: string
  chunkIndex: number
  sectionTitle?: string
  pageNumber?: number
  sheetName?: string
  slideNumber?: number
  metadata?: Record<string, unknown>
}

export interface EnterpriseLibraryUploadInput {
  workspaceId: string
  projectId?: string | null
  title?: string
  sourceType?: KnowledgeSourceType
  description?: string
  tags?: string[]
  sensitivityLevel?: SensitivityLevel
}

export interface EnterpriseLibraryMetadataInput {
  title?: string
  description?: string | null
  sourceType?: KnowledgeSourceType
  sensitivityLevel?: SensitivityLevel
  allowedAgentTypes?: string[]
  deniedAgentTypes?: string[]
  canUseForExternalResponse?: boolean
  requireHumanApproval?: boolean
  tags?: string[]
  projectId?: string | null
}
