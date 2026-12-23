export class RuntimeRouteError extends Error {
    status: number
    details?: unknown

    constructor(status: number, message: string, details?: unknown) {
        super(message)
        this.name = 'RuntimeRouteError'
        this.status = status
        this.details = details
    }
}
