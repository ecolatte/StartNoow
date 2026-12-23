'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

/**
 * Skeleton loader for project workspace
 * Shows immediately while data loads for better perceived performance
 */
export function ProjectWorkspaceSkeleton({ projectName }: { projectName?: string }) {
    return (
        <div className="h-full flex flex-col">
            {/* Header */}
            <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-10">
                <div className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                        {/* Project icon */}
                        <Skeleton className="h-8 w-8 rounded" />
                        {/* Project name - show real name if available */}
                        {projectName ? (
                            <h1 className="text-lg font-semibold">{projectName}</h1>
                        ) : (
                            <Skeleton className="h-6 w-48" />
                        )}
                        {/* Status badge */}
                        <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                    <div className="flex items-center gap-2">
                        {/* Action buttons */}
                        <Skeleton className="h-8 w-8 rounded" />
                        <Skeleton className="h-8 w-8 rounded" />
                    </div>
                </div>

                {/* Tabs */}
                <div className="px-4 pb-2">
                        <Tabs defaultValue="overview">
                            <TabsList>
                                <TabsTrigger value="overview" disabled>概览</TabsTrigger>
                                <TabsTrigger value="tasks" disabled>任务</TabsTrigger>
                                <TabsTrigger value="updates" disabled>进程</TabsTrigger>
                            </TabsList>
                        </Tabs>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto p-4">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Main content area */}
                    <div className="lg:col-span-2 space-y-4">
                        {/* Latest update card */}
                        <Card>
                            <CardHeader className="pb-2">
                                <div className="flex items-center justify-between">
                                    <Skeleton className="h-5 w-24" />
                                    <Skeleton className="h-4 w-16" />
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-full" />
                                    <Skeleton className="h-4 w-3/4" />
                                </div>
                            </CardContent>
                        </Card>

                        {/* Task stats card */}
                        <Card>
                            <CardHeader className="pb-2">
                                <Skeleton className="h-5 w-20" />
                            </CardHeader>
                            <CardContent>
                                <div className="grid grid-cols-4 gap-4">
                                    {[1, 2, 3, 4].map(i => (
                                        <div key={i} className="text-center">
                                            <Skeleton className="h-8 w-12 mx-auto mb-1" />
                                            <Skeleton className="h-3 w-16 mx-auto" />
                                        </div>
                                    ))}
                                </div>
                                <Skeleton className="h-2 w-full mt-4 rounded-full" />
                            </CardContent>
                        </Card>

                        {/* Description card */}
                        <Card>
                            <CardHeader className="pb-2">
                                <Skeleton className="h-5 w-16" />
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-full" />
                                    <Skeleton className="h-4 w-full" />
                                    <Skeleton className="h-4 w-2/3" />
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-4">
                        {/* Properties card */}
                        <Card>
                            <CardHeader className="pb-2">
                                <Skeleton className="h-5 w-16" />
                            </CardHeader>
                            <CardContent className="space-y-3">
                                {[1, 2, 3, 4, 5].map(i => (
                                    <div key={i} className="flex items-center justify-between">
                                        <Skeleton className="h-4 w-16" />
                                        <Skeleton className="h-4 w-24" />
                                    </div>
                                ))}
                            </CardContent>
                        </Card>

                        {/* Members card */}
                        <Card>
                            <CardHeader className="pb-2">
                                <Skeleton className="h-5 w-16" />
                            </CardHeader>
                            <CardContent>
                                <div className="flex gap-2">
                                    {[1, 2, 3].map(i => (
                                        <Skeleton key={i} className="h-8 w-8 rounded-full" />
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </div>
    )
}

/**
 * Inline skeleton for specific sections
 */
export function TaskStatsSkeleton() {
    return (
        <div className="grid grid-cols-4 gap-4">
            {[1, 2, 3, 4].map(i => (
                <div key={i} className="text-center animate-pulse">
                    <Skeleton className="h-8 w-12 mx-auto mb-1" />
                    <Skeleton className="h-3 w-16 mx-auto" />
                </div>
            ))}
        </div>
    )
}
