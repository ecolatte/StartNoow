import fs from "node:fs"
import path from "node:path"
import {
    APP_RELEASE_DATE,
    APP_SEMVER,
    CHANGELOG_REMINDER,
    CHANGELOG_REVIEWED_FOR_VERSION,
} from "../src/lib/release-config"

const PACKAGE_JSON_PATH = path.resolve(process.cwd(), "package.json")
const NVMRC_PATH = path.resolve(process.cwd(), ".nvmrc")
const CHANGELOG_CONTENT_PATH = path.resolve(process.cwd(), "src/lib/i18n/content.ts")

function countMatches(source: string, pattern: RegExp) {
    return Array.from(source.matchAll(pattern)).length
}

function fail(message: string): never {
    console.error(`[version-sync] ${message}`)
    process.exit(1)
}

function checkNodeVersion() {
    const requiredNodeVersion = fs.existsSync(NVMRC_PATH)
        ? fs.readFileSync(NVMRC_PATH, "utf8").trim()
        : null

    if (!requiredNodeVersion) return

    const requiredMajor = Number.parseInt(requiredNodeVersion.replace(/^v/, "").split(".")[0] ?? "", 10)
    const currentMajor = Number.parseInt(process.versions.node.split(".")[0] ?? "", 10)

    if (!Number.isFinite(requiredMajor) || !Number.isFinite(currentMajor)) return

    if (currentMajor !== requiredMajor) {
        fail(
            `需要 Node ${requiredNodeVersion}，当前是 ${process.version}。请切换到 `.concat(
                `.nvmrc 指定的版本后再运行 build/dev/start。`
            )
        )
    }
}

function main() {
    checkNodeVersion()

    const packageJson = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
        version?: string
    }

    if (packageJson.version !== APP_SEMVER) {
        fail(`package.json version (${packageJson.version ?? "missing"}) must match release-config (${APP_SEMVER}).`)
    }

    if (CHANGELOG_REVIEWED_FOR_VERSION !== APP_SEMVER) {
        fail(`${CHANGELOG_REMINDER} 当前版本=${APP_SEMVER}，changelogReviewedForVersion=${CHANGELOG_REVIEWED_FOR_VERSION}。`)
    }

    const changelogSource = fs.readFileSync(CHANGELOG_CONTENT_PATH, "utf8")
    const versionBindingCount = countMatches(changelogSource, /version:\s*APP_VERSION/g)
    const dateBindingCount = countMatches(changelogSource, /date:\s*APP_RELEASE_DATE/g)

    if (versionBindingCount !== 2 || dateBindingCount !== 2) {
        fail(
            `官网更新日志的最新版本和发布日期必须统一引用版本配置。请确认 src/lib/i18n/content.ts 中中英文最新条目使用 APP_VERSION 和 APP_RELEASE_DATE。`
        )
    }

    console.log(
        `[version-sync] OK version=${APP_SEMVER} releaseDate=${APP_RELEASE_DATE} changelogReviewedForVersion=${CHANGELOG_REVIEWED_FOR_VERSION}`
    )
}

main()
