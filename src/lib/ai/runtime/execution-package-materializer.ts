import { createHash } from 'crypto'
import { mkdir, mkdtemp, writeFile } from 'fs/promises'
import os from 'os'
import path from 'path'
import type { ExecutionPackageTargetDriver } from './execution-package-ir'
import type { HostExecutionPackage } from './execution-package-compiler'

export interface ExecutionPackageMaterializationPolicy {
    rootStrategy?: 'TEMP_DIR' | 'REPO_SAFE_DIR' | 'IN_MEMORY'
    allowDiskWrite?: boolean
    allowEnvInjection?: boolean
    allowCacheReuse?: boolean
    fallbackStrategy?: 'PROMPT_ONLY' | 'ENV_ONLY' | 'FAIL'
}

export interface MaterializedExecutionPackageFile {
    relativePath: string
    absolutePath?: string | null
    contentHash: string
}

export interface MaterializedExecutionPackage {
    driver: ExecutionPackageTargetDriver
    packageId: string
    rootPath?: string | null
    fileManifest: MaterializedExecutionPackageFile[]
    env: Record<string, string>
    cliArgs: string[]
    policy?: ExecutionPackageMaterializationPolicy | null
    cleanupPolicy?: Record<string, unknown> | null
    metadata: Record<string, unknown>
}

export interface ExecutionPackageMaterializer {
    materialize(pkg: HostExecutionPackage): Promise<MaterializedExecutionPackage>
}

function buildContentHash(content: string): string {
    return createHash('sha256').update(content).digest('hex')
}

function buildPackageId(pkg: HostExecutionPackage): string {
    return createHash('sha256')
        .update(JSON.stringify({
            driver: pkg.driver,
            packageKind: pkg.packageKind,
            files: pkg.files.map(file => ({
                relativePath: file.relativePath,
                contentHash: buildContentHash(file.content),
            })),
            env: pkg.env,
            cliArgs: pkg.cliArgs,
            metadata: pkg.metadata,
        }))
        .digest('hex')
}

function ensurePackageRelativePath(relativePath: string): string {
    const normalizedPath = path.posix.normalize(relativePath)
    if (
        normalizedPath.length === 0
        || normalizedPath === '.'
        || normalizedPath.startsWith('../')
        || normalizedPath.includes('/../')
    ) {
        throw new Error(`Execution package file path escapes package root: ${relativePath}`)
    }

    return normalizedPath
}

export class InMemoryExecutionPackageMaterializer implements ExecutionPackageMaterializer {
    constructor(
        private readonly policy: ExecutionPackageMaterializationPolicy = {
            rootStrategy: 'IN_MEMORY',
            allowDiskWrite: false,
            allowEnvInjection: true,
            allowCacheReuse: true,
            fallbackStrategy: 'PROMPT_ONLY',
        }
    ) { }

    async materialize(pkg: HostExecutionPackage): Promise<MaterializedExecutionPackage> {
        return {
            driver: pkg.driver,
            packageId: buildPackageId(pkg),
            rootPath: null,
            fileManifest: pkg.files.map(file => ({
                relativePath: ensurePackageRelativePath(file.relativePath),
                absolutePath: null,
                contentHash: buildContentHash(file.content),
            })),
            env: { ...pkg.env },
            cliArgs: [...pkg.cliArgs],
            policy: this.policy,
            cleanupPolicy: {
                strategy: 'none',
            },
            metadata: {
                ...pkg.metadata,
                materializationMode: 'IN_MEMORY',
                materializedFileCount: pkg.files.length,
            },
        }
    }
}

export interface TempDirExecutionPackageMaterializerOptions {
    parentDir?: string
    packagePrefix?: string
    policy?: ExecutionPackageMaterializationPolicy
}

export class TempDirExecutionPackageMaterializer implements ExecutionPackageMaterializer {
    private readonly policy: ExecutionPackageMaterializationPolicy
    private readonly parentDir: string
    private readonly packagePrefix: string

    constructor(options: TempDirExecutionPackageMaterializerOptions = {}) {
        this.parentDir = options.parentDir ?? os.tmpdir()
        this.packagePrefix = options.packagePrefix ?? 'startnoow-execution-package-'
        this.policy = options.policy ?? {
            rootStrategy: 'TEMP_DIR',
            allowDiskWrite: true,
            allowEnvInjection: true,
            allowCacheReuse: false,
            fallbackStrategy: 'FAIL',
        }
    }

    async materialize(pkg: HostExecutionPackage): Promise<MaterializedExecutionPackage> {
        const rootPath = await mkdtemp(path.join(this.parentDir, this.packagePrefix))
        const fileManifest: MaterializedExecutionPackageFile[] = []

        for (const file of pkg.files) {
            const relativePath = ensurePackageRelativePath(file.relativePath)
            const absolutePath = path.join(rootPath, relativePath)

            await mkdir(path.dirname(absolutePath), { recursive: true })
            await writeFile(absolutePath, file.content, 'utf8')

            fileManifest.push({
                relativePath,
                absolutePath,
                contentHash: buildContentHash(file.content),
            })
        }

        return {
            driver: pkg.driver,
            packageId: buildPackageId(pkg),
            rootPath,
            fileManifest,
            env: { ...pkg.env },
            cliArgs: [...pkg.cliArgs],
            policy: this.policy,
            cleanupPolicy: {
                strategy: 'delete_root_dir',
            },
            metadata: {
                ...pkg.metadata,
                materializationMode: 'TEMP_DIR',
                materializedFileCount: pkg.files.length,
            },
        }
    }
}
