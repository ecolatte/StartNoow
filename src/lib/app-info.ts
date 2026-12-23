import { APP_SEMVER } from "@/lib/release-config"

export const APP_NAME = "StartNoow"
export const APP_TAGLINE = "The Intelligent OS for Business"

export function formatAppVersion(version: string) {
    return `v${version}`
}

export const APP_VERSION = formatAppVersion(APP_SEMVER)
export const APP_MARKETING_BADGE = `${APP_NAME} ${APP_VERSION}`
