import type { HostExecutionPackage } from './execution-package-compiler'
import type { ExecutionPackageIR } from './execution-package-ir'
import type { MaterializedExecutionPackage } from './execution-package-materializer'
import { RunBundle } from './types'

export interface ToolRuntimeMaterializeResult {
    ir: ExecutionPackageIR
    hostPackage: HostExecutionPackage
    materializedPackage: MaterializedExecutionPackage
    revisionMetadata?: {
        packageHash?: string
        packageKind?: string
        [key: string]: unknown
    }
}

export interface ToolRuntime {
    materialize(bundle: RunBundle): Promise<void | ToolRuntimeMaterializeResult>
}
