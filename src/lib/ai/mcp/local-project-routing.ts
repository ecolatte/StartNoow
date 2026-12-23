import { stat } from 'fs/promises'
import path from 'path'

type JsonRecord = Record<string, unknown>
type BundleLike = {
    envelope: object & {
        projectId?: string | null
        contextPayload?: unknown
    }
}

export interface LocalExecutionTarget {
    projectId?: string | null
    projectName?: string | null
    repositoryId?: string | null
    repositoryName?: string | null
    repositoryPathHint?: string | null
    workingDirectoryHint?: string | null
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0
        ? value.trim()
        : null
}

function buildLookupKeys(target: LocalExecutionTarget): string[] {
    return [
        target.repositoryId ? `repositoryId:${target.repositoryId}` : null,
        target.projectId ? `projectId:${target.projectId}` : null,
        target.repositoryName ? `repositoryName:${target.repositoryName}` : null,
        target.projectName ? `projectName:${target.projectName}` : null,
    ].filter((value): value is string => Boolean(value))
}

function normalizeCwd(baseCwd: string, candidate: string | null | undefined): string | null {
    if (!candidate) {
        return null
    }

    return path.isAbsolute(candidate)
        ? path.normalize(candidate)
        : path.resolve(baseCwd, candidate)
}

export function parseLocalExecutionCwdMap(value: string | undefined): Record<string, string> {
    if (!value?.trim()) {
        return {}
    }

    let parsed: unknown
    try {
        parsed = JSON.parse(value)
    } catch (error) {
        throw new Error(`Invalid local execution cwd map JSON: ${(error as Error).message}`)
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Local execution cwd map must be a JSON object')
    }

    const cwdMap: Record<string, string> = {}
    for (const [key, rawValue] of Object.entries(parsed)) {
        const normalizedKey = key.trim()
        const normalizedValue = typeof rawValue === 'string' ? rawValue.trim() : ''
        if (!normalizedKey || !normalizedValue) {
            continue
        }
        cwdMap[normalizedKey] = normalizedValue
    }

    return cwdMap
}

export function extractLocalExecutionTarget(bundle: BundleLike): LocalExecutionTarget {
    const envelope = asRecord(bundle.envelope) ?? {}
    const contextPayload = asRecord(envelope.contextPayload)
    const localExecutionTarget = asRecord(contextPayload?.localExecutionTarget)
    const executionThread = asRecord(contextPayload?.executionThread)
    const executionReadyTaskPacket = asRecord(contextPayload?.executionReadyTaskPacket)

    return {
        projectId: asString(envelope.projectId) ?? asString(localExecutionTarget?.projectId),
        projectName: asString(localExecutionTarget?.projectName),
        repositoryId:
            asString(localExecutionTarget?.repositoryId)
            ?? asString(executionThread?.targetRepositoryId),
        repositoryName:
            asString(localExecutionTarget?.repositoryName)
            ?? asString(executionReadyTaskPacket?.targetRepositoryName),
        repositoryPathHint:
            asString(localExecutionTarget?.repositoryPathHint)
            ?? asString(executionReadyTaskPacket?.repositoryPathHint),
        workingDirectoryHint:
            asString(localExecutionTarget?.workingDirectoryHint)
            ?? asString(executionReadyTaskPacket?.workingDirectoryHint),
    }
}

export function resolveLocalExecutionCwd(input: {
    defaultCwd: string
    target: LocalExecutionTarget
    cwdMap?: Record<string, string>
}): string {
    const { defaultCwd, target, cwdMap } = input

    for (const key of buildLookupKeys(target)) {
        const mappedPath = normalizeCwd(defaultCwd, cwdMap?.[key])
        if (mappedPath) {
            return mappedPath
        }
    }

    const hintedPath = normalizeCwd(
        defaultCwd,
        target.workingDirectoryHint ?? target.repositoryPathHint
    )
    if (hintedPath) {
        return hintedPath
    }

    return defaultCwd
}

export function buildLocalExecutionEnv(target: LocalExecutionTarget): Record<string, string> {
    return {
        ...(target.projectId ? { STARTNOOW_PROJECT_ID: target.projectId } : {}),
        ...(target.projectName ? { STARTNOOW_PROJECT_NAME: target.projectName } : {}),
        ...(target.repositoryId ? { STARTNOOW_TARGET_REPOSITORY_ID: target.repositoryId } : {}),
        ...(target.repositoryName ? { STARTNOOW_TARGET_REPOSITORY_NAME: target.repositoryName } : {}),
        ...(target.repositoryPathHint ? { STARTNOOW_REPOSITORY_PATH_HINT: target.repositoryPathHint } : {}),
        ...(target.workingDirectoryHint ? { STARTNOOW_WORKING_DIRECTORY_HINT: target.workingDirectoryHint } : {}),
    }
}

async function defaultPathExists(candidatePath: string): Promise<boolean> {
    try {
        const candidateStat = await stat(candidatePath)
        return candidateStat.isDirectory()
    } catch {
        return false
    }
}

export async function evaluateLocalExecutionReadiness(input: {
    bundle: BundleLike
    defaultCwd: string
    cwdMap?: Record<string, string>
    pathExists?: (candidatePath: string) => Promise<boolean> | boolean
}): Promise<{
    target: LocalExecutionTarget
    resolvedCwd: string
    exists: boolean
}> {
    const target = extractLocalExecutionTarget(input.bundle)
    const resolvedCwd = resolveLocalExecutionCwd({
        defaultCwd: input.defaultCwd,
        target,
        cwdMap: input.cwdMap,
    })
    const exists = await (input.pathExists ?? defaultPathExists)(resolvedCwd)

    return {
        target,
        resolvedCwd,
        exists,
    }
}
