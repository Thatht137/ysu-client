import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  extractLicenseTexts,
  generateOssNotices,
  writeOssNotices,
  type OssNoticesDocument,
} from "./generate-oss-notices"

const tempDirs: string[] = []

function makeWorkspace(): string {
  const cwd = mkdtempSync(join(tmpdir(), "orahako-oss-notices-test-"))
  tempDirs.push(cwd)
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({ name: "orahako", version: "1.2.3", license: "GPL-3.0" }),
    "utf8"
  )
  writeFileSync(join(cwd, "LICENSE"), "Orahako GPL license text\n", "utf8")
  return cwd
}

function makePackage(cwd: string, name: string, files: Record<string, string>): string {
  const packageDir = join(cwd, "installed", name)
  mkdirSync(packageDir, { recursive: true })
  for (const [fileName, text] of Object.entries(files)) {
    writeFileSync(join(packageDir, fileName), text, "utf8")
  }
  return packageDir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe("generate-oss-notices", () => {
  it("deduplicates by name and version, excludes workspace packages, and sorts stably", () => {
    const cwd = makeWorkspace()
    const alphaOne = makePackage(cwd, "alpha", { LICENSE: "Alpha 1 license" })
    const alphaTwo = makePackage(cwd, "alpha-2", { "LICENSE.md": "Alpha 2 license" })
    const zeta = makePackage(cwd, "zeta", { LICENSE: "Zeta license" })
    const now = () => new Date("2026-01-02T03:04:05.000Z")

    const document = generateOssNotices({
      cwd,
      now,
      listLicenses: () => ({
        MIT: [
          {
            name: "zeta",
            versions: ["1.0.0"],
            paths: [zeta],
            homepage: "https://example.com/zeta",
            author: "Zeta Team",
          },
          {
            name: "alpha",
            versions: ["2.0.0", "1.0.0"],
            paths: [alphaTwo, alphaOne],
          },
          {
            name: "alpha",
            versions: ["1.0.0"],
            paths: [makePackage(cwd, "duplicate", { LICENSE: "Wrong duplicate" })],
          },
          { name: "@orahako/internal", versions: ["1.0.0"], paths: [] },
        ],
      }),
    })

    expect(document.generatedAt).toBe("2026-01-02T03:04:05.000Z")
    expect(document.packages.map((pkg) => `${pkg.name}@${pkg.version}`)).toEqual([
      "orahako@1.2.3",
      "alpha@1.0.0",
      "alpha@2.0.0",
      "zeta@1.0.0",
    ])
    expect(document.packages[0]?.texts).toEqual([
      { name: "LICENSE", text: "Orahako GPL license text" },
    ])
    expect(document.packages[1]?.texts[0]?.text).toBe("Alpha 1 license")
    expect(document.packages[3]).toMatchObject({
      license: "MIT",
      url: "https://example.com/zeta",
      author: "Zeta Team",
    })
  })

  it("extracts LICENSE, COPYING, and NOTICE files while ignoring unrelated files", () => {
    const cwd = makeWorkspace()
    const packageDir = makePackage(cwd, "many-files", {
      "NOTICE.md": "Notice text",
      "LICENSE.txt": "License text",
      COPYING: "Copying text",
      "README.md": "Not a license",
    })

    const texts = extractLicenseTexts({
      cwd,
      packageName: "many-files",
      packageVersion: "1.0.0",
      license: "Apache-2.0",
      packageDir,
    })

    expect(texts).toEqual([
      { name: "COPYING", text: "Copying text" },
      { name: "LICENSE.txt", text: "License text" },
      { name: "NOTICE.md", text: "Notice text" },
    ])
  })

  it("uses the shared Next license for @next packages without local license files", () => {
    const cwd = makeWorkspace()
    const packageDir = makePackage(cwd, "next-empty", { "package.json": "{}" })
    const nextDir = join(cwd, "node_modules", "next")
    mkdirSync(nextDir, { recursive: true })
    writeFileSync(join(nextDir, "license.md"), "Shared Next.js MIT license", "utf8")

    expect(
      extractLicenseTexts({
        cwd,
        packageName: "@next/env",
        packageVersion: "16.0.0",
        license: "MIT",
        packageDir,
      })
    ).toEqual([{ name: "next/license.md", text: "Shared Next.js MIT license" }])
  })

  it("returns a clear standard declaration instead of throwing when text is missing", () => {
    const cwd = makeWorkspace()
    const onWarning = vi.fn()
    const texts = extractLicenseTexts({
      cwd,
      packageName: "missing-text",
      packageVersion: "4.5.6",
      license: "BSD-3-Clause",
      packageDir: join(cwd, "does-not-exist"),
      onWarning,
    })

    expect(texts).toHaveLength(1)
    expect(texts[0]?.name).toBe("Generated license declaration")
    expect(texts[0]?.text).toContain("missing-text@4.5.6")
    expect(texts[0]?.text).toContain("Reported license: BSD-3-Clause")
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining("missing-text@4.5.6"))
  })

  it("keeps a valid Orahako-only document if the pnpm inventory fails", () => {
    const cwd = makeWorkspace()
    const onWarning = vi.fn()
    const document = generateOssNotices({
      cwd,
      listLicenses: () => {
        throw new Error("pnpm unavailable")
      },
      onWarning,
    })

    expect(document.packages).toHaveLength(1)
    expect(document.packages[0]?.name).toBe("orahako")
    expect(onWarning).toHaveBeenCalledWith(expect.stringContaining("pnpm unavailable"))
  })

  it("writes the expected JSON structure with a trailing newline", () => {
    const cwd = makeWorkspace()
    const document: OssNoticesDocument = {
      generatedAt: "2026-01-02T03:04:05.000Z",
      packages: [
        {
          name: "orahako",
          version: "1.2.3",
          license: "GPL-3.0",
          texts: [{ name: "LICENSE", text: "License" }],
        },
      ],
    }
    const outputPath = join(cwd, "public", "generated", "oss-notices.json")
    writeOssNotices(document, outputPath)

    const raw = readFileSync(outputPath, "utf8")
    expect(raw.endsWith("\n")).toBe(true)
    expect(JSON.parse(raw)).toEqual(document)
    expect(Object.keys(JSON.parse(raw))).toEqual(["generatedAt", "packages"])
  })
})
