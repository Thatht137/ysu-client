#!/usr/bin/env tsx
import { spawnSync } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export interface OssNoticeText {
  readonly name: string
  readonly text: string
}

export interface OssNoticePackage {
  readonly name: string
  readonly version: string
  readonly license: string
  readonly url?: string
  readonly author?: string
  readonly texts: OssNoticeText[]
}

export interface OssNoticesDocument {
  readonly generatedAt: string
  readonly packages: OssNoticePackage[]
}

interface PnpmLicenseEntry {
  readonly name: string
  readonly versions: string[]
  readonly paths: Array<string | undefined>
  readonly license?: string
  readonly author?: string
  readonly homepage?: string
}

export type PnpmLicenseReport = Record<string, PnpmLicenseEntry[]>

export interface GenerateOssNoticesOptions {
  readonly cwd?: string
  readonly now?: () => Date
  readonly listLicenses?: (cwd: string) => unknown
  readonly onWarning?: (message: string) => void
}

export interface ExtractLicenseTextsOptions {
  readonly cwd: string
  readonly packageName: string
  readonly packageVersion: string
  readonly license: string
  readonly packageDir?: string
  readonly onWarning?: (message: string) => void
}

const LICENSE_FILE_PATTERN = /^(?:LICENSE|LICENCE|COPYING|NOTICE)/i
const FALLBACK_TEXT_NAME = "Generated license declaration"

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

export function createFallbackLicenseText(
  packageName: string,
  packageVersion: string,
  license: string
): string {
  return [
    `${packageName}@${packageVersion}`,
    `Reported license: ${license}`,
    "",
    "The corresponding license text was not available in the installed package when this notice file was generated. The licensing metadata above was reported by pnpm; consult the package or its project page for the authoritative license text.",
  ].join("\n")
}

export function parsePnpmLicenseReport(stdout: string): unknown {
  const parsed: unknown = JSON.parse(stdout)
  if (!isRecord(parsed)) {
    throw new Error("pnpm licenses list returned an unexpected JSON structure")
  }
  return parsed
}

export function normalizePnpmLicenseReport(report: unknown): PnpmLicenseReport {
  if (!isRecord(report)) return {}

  const normalized: Record<string, PnpmLicenseEntry[]> = {}
  for (const [groupLicense, rawEntries] of Object.entries(report)) {
    if (!Array.isArray(rawEntries)) continue
    const entries: PnpmLicenseEntry[] = []
    for (const rawEntry of rawEntries) {
      if (!isRecord(rawEntry)) continue
      const name = nonEmptyString(rawEntry.name)
      if (!name || !Array.isArray(rawEntry.versions)) continue

      const versions = rawEntry.versions.map((version) =>
        typeof version === "string" ? version : ""
      )
      const rawPaths = Array.isArray(rawEntry.paths) ? rawEntry.paths : []
      const paths = versions.map((_, index) => nonEmptyString(rawPaths[index]))
      const entryLicense = nonEmptyString(rawEntry.license)
      const author = nonEmptyString(rawEntry.author)
      const homepage = nonEmptyString(rawEntry.homepage)
      entries.push({
        name,
        versions,
        paths,
        ...(entryLicense || groupLicense ? { license: entryLicense || groupLicense } : {}),
        ...(author ? { author } : {}),
        ...(homepage ? { homepage } : {}),
      })
    }
    normalized[groupLicense] = entries
  }
  return normalized
}

export function listPnpmLicenses(cwd: string): unknown {
  const result =
    process.platform === "win32"
      ? spawnSync(
          process.env.ComSpec || "cmd.exe",
          ["/d", "/s", "/c", "pnpm licenses list --prod --json"],
          {
            cwd,
            encoding: "utf8",
            maxBuffer: 64 * 1024 * 1024,
          }
        )
      : spawnSync("pnpm", ["licenses", "list", "--prod", "--json"], {
          cwd,
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        })
  if (result.error) throw result.error
  if (result.status !== 0) {
    const detail = result.stderr.trim() || `pnpm exited with status ${result.status ?? "unknown"}`
    throw new Error(`Unable to list production dependency licenses: ${detail}`)
  }
  return parsePnpmLicenseReport(result.stdout)
}

function readTextFile(path: string): string | undefined {
  try {
    const text = readFileSync(path, "utf8")
      .replace(/^\uFEFF/, "")
      .trim()
    return text || undefined
  } catch {
    return undefined
  }
}

export function extractLicenseTexts(options: ExtractLicenseTextsOptions): OssNoticeText[] {
  const texts: OssNoticeText[] = []
  if (options.packageDir) {
    let fileNames: string[] = []
    try {
      fileNames = readdirSync(options.packageDir, { withFileTypes: true })
        .filter(
          (entry) =>
            (entry.isFile() || entry.isSymbolicLink()) && LICENSE_FILE_PATTERN.test(entry.name)
        )
        .map((entry) => entry.name)
        .sort(compareText)
    } catch {
      // A missing or unreadable package directory is handled by the declaration below.
    }

    for (const fileName of fileNames) {
      const text = readTextFile(join(options.packageDir, fileName))
      if (text) texts.push({ name: fileName, text })
    }
  }

  if (texts.length === 0 && options.packageName.startsWith("@next/")) {
    const text = readTextFile(join(options.cwd, "node_modules", "next", "license.md"))
    if (text) texts.push({ name: "next/license.md", text })
  }

  if (texts.length === 0) {
    options.onWarning?.(
      `No license text found for ${options.packageName}@${options.packageVersion}; using a generated declaration.`
    )
    return [
      {
        name: FALLBACK_TEXT_NAME,
        text: createFallbackLicenseText(
          options.packageName,
          options.packageVersion,
          options.license
        ),
      },
    ]
  }
  return texts
}

function readRootPackage(cwd: string): OssNoticePackage {
  const manifest: unknown = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"))
  if (!isRecord(manifest)) throw new Error("Root package.json has an invalid structure")
  const name = nonEmptyString(manifest.name) ?? "orahako"
  const version = nonEmptyString(manifest.version) ?? "0.0.0"
  const license = nonEmptyString(manifest.license) ?? "GPL-3.0"
  const licenseText = readTextFile(join(cwd, "LICENSE"))
  return {
    name,
    version,
    license,
    texts: licenseText
      ? [{ name: "LICENSE", text: licenseText }]
      : [
          {
            name: FALLBACK_TEXT_NAME,
            text: createFallbackLicenseText(name, version, license),
          },
        ],
  }
}

export function generateOssNotices(options: GenerateOssNoticesOptions = {}): OssNoticesDocument {
  const cwd = options.cwd ?? process.cwd()
  const onWarning =
    options.onWarning ?? ((message: string) => console.warn(`[oss-notices] ${message}`))
  const rootPackage = readRootPackage(cwd)
  const packages = new Map<string, OssNoticePackage>([
    [`${rootPackage.name}@${rootPackage.version}`, rootPackage],
  ])

  let rawReport: unknown = {}
  try {
    rawReport = (options.listLicenses ?? listPnpmLicenses)(cwd)
  } catch (error) {
    onWarning(
      `Unable to collect third-party licenses; keeping the Orahako notice only: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  const report = normalizePnpmLicenseReport(rawReport)
  for (const groupLicense of Object.keys(report).sort(compareText)) {
    for (const entry of report[groupLicense] ?? []) {
      if (entry.name.startsWith("@orahako/")) continue
      for (const [index, rawVersion] of entry.versions.entries()) {
        const version = rawVersion.trim()
        if (!version) continue
        const key = `${entry.name}@${version}`
        if (packages.has(key)) continue

        try {
          const license = entry.license || groupLicense || "UNKNOWN"
          packages.set(key, {
            name: entry.name,
            version,
            license,
            ...(entry.homepage ? { url: entry.homepage } : {}),
            ...(entry.author ? { author: entry.author } : {}),
            texts: extractLicenseTexts({
              cwd,
              packageName: entry.name,
              packageVersion: version,
              license,
              ...(entry.paths[index] ? { packageDir: entry.paths[index] } : {}),
              onWarning,
            }),
          })
        } catch (error) {
          onWarning(
            `Unable to read notices for ${key}; using a generated declaration: ${
              error instanceof Error ? error.message : String(error)
            }`
          )
          const license = entry.license || groupLicense || "UNKNOWN"
          packages.set(key, {
            name: entry.name,
            version,
            license,
            ...(entry.homepage ? { url: entry.homepage } : {}),
            ...(entry.author ? { author: entry.author } : {}),
            texts: [
              {
                name: FALLBACK_TEXT_NAME,
                text: createFallbackLicenseText(entry.name, version, license),
              },
            ],
          })
        }
      }
    }
  }

  const thirdPartyPackages = Array.from(packages.values())
    .filter((pkg) => pkg !== rootPackage)
    .sort((a, b) => compareText(a.name, b.name) || compareText(a.version, b.version))

  return {
    generatedAt: (options.now ?? (() => new Date()))().toISOString(),
    packages: [rootPackage, ...thirdPartyPackages],
  }
}

export function writeOssNotices(document: OssNoticesDocument, outputPath: string): void {
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8")
}

function main(): void {
  const cwd = process.cwd()
  const outputPath = join(cwd, "public", "generated", "oss-notices.json")
  const document = generateOssNotices({ cwd })
  writeOssNotices(document, outputPath)
  console.log(`[oss-notices] Wrote ${document.packages.length} packages to ${outputPath}`)
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
