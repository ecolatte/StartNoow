export type ResourceType = 'WORKSPACE' | 'PROJECT' | 'TASK' | 'TASK_COMMENT' | 'DOCUMENT' | 'TRANSACTION' | 'INVOICE' | 'MEMBER' | 'UPDATE' | 'UPDATE_COMMENT' | 'SETTINGS' | 'CLIENT' | 'NAVIGATION' | 'ENTERPRISE_LIBRARY'
export type ActionType = 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'MANAGE'

export interface AuthContext {
    userId: string
}

export interface PermissionError {
    success: false
    message: string
}

export function isPermissionError(result: unknown): result is PermissionError {
    return (
        typeof result === 'object' &&
        result !== null &&
        'success' in result &&
        (result as any).success === false &&
        'message' in result
    )
}
