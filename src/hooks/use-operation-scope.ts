"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useUIStore } from "@/stores/ui-store"
import { buildFullPath, type OperationScopeEntity, type OperationScopeInput, type OperationSurface } from "@/lib/ai/operation-scope"

interface UseOperationScopeOptions {
    workspaceId?: string | null
    surface: OperationSurface
    subView?: string
    rootEntity?: OperationScopeEntity
    focusedEntity?: OperationScopeEntity
    surfaceState?: Record<string, unknown>
    enabled?: boolean
}

export function useOperationScope({
    workspaceId,
    surface,
    subView,
    rootEntity,
    focusedEntity,
    surfaceState,
    enabled = true,
}: UseOperationScopeOptions) {
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const setOperationScope = useUIStore((state) => state.setOperationScope)

    const fullPath = React.useMemo(
        () => buildFullPath(pathname, searchParams),
        [pathname, searchParams]
    )
    const rootEntityKey = JSON.stringify(rootEntity ?? null)
    const focusedEntityKey = JSON.stringify(focusedEntity ?? null)
    const surfaceStateKey = JSON.stringify(surfaceState ?? null)

    React.useEffect(() => {
        if (!enabled || !workspaceId) return

        const scope: OperationScopeInput = {
            workspaceId,
            surface,
            fullPath,
            subView,
            rootEntity,
            focusedEntity,
            surfaceState,
        }

        setOperationScope(scope)
    }, [
        enabled,
        workspaceId,
        surface,
        fullPath,
        subView,
        rootEntityKey,
        focusedEntityKey,
        surfaceStateKey,
        setOperationScope,
    ])
}
