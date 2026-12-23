export const releaseConfig = {
    version: "1.5.4",
    latestReleaseDate: "2026-06-05",
    changelogReviewedForVersion: "1.5.4",
    changelogReminder:
        "版本号变更后，请同步补充官网更新日志内容（src/lib/i18n/content.ts），并把 changelogReviewedForVersion 更新为当前版本。",
} as const

export const APP_SEMVER = releaseConfig.version
export const APP_RELEASE_DATE = releaseConfig.latestReleaseDate
export const CHANGELOG_REVIEWED_FOR_VERSION = releaseConfig.changelogReviewedForVersion
export const CHANGELOG_REMINDER = releaseConfig.changelogReminder
