import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { runInNewContext } from "node:vm"
import { ModuleKind, ScriptTarget, transpileModule } from "typescript"
import { describe, expect, it, vi, type Mock } from "vitest"

const expectedHash = "a".repeat(64)
const maxDownloadBytes = 256 * 1024 * 1024
const filesCapabilityUrl = new URL(
  "../../entry/src/main/ets/bridge/capabilities/FilesCapability.ets",
  import.meta.url
)
const fileExporterUrl = new URL(
  "../../entry/src/main/ets/bridge/capabilities/FileExporter.ets",
  import.meta.url
)

type ProgressHandler = (totalSize: number, transferredSize: number) => void

type SessionConfiguration = {
  requestConfiguration: {
    transfer: {
      autoRedirect: boolean
      timeout: { connectMs: number; transferMs: number }
    }
    tracing: { httpEventsHandler: { onDownloadProgress: ProgressHandler } }
  }
}

type MockContext = {
  cacheDir: string
  filesDir: string
  startAbility: Mock
}

type MockSession = {
  downloadToFile: Mock
  cancel: Mock
  close: Mock
}

type FileIoMock = {
  OpenMode: { READ_WRITE: number; TRUNC: number; CREATE: number }
  mkdirSync: Mock
  accessSync: Mock
  unlinkSync: Mock
  rmdirSync: Mock
}

type TestHarness = {
  capability: Capability
  context: MockContext
  createSession: Mock
  dispatch: Mock
  exportFileWithPicker: Mock
  fileIo: FileIoMock
  fileUri: { getUriFromPath: Mock }
  hash: { hash: Mock }
}

type Capability = {
  descriptor: { id: string; version: number; methods: string[] }
  invoke(method: string, payload?: Record<string, unknown>): Promise<unknown>
  dispose(): void
}

function transpile(url: URL): string {
  return transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
    compilerOptions: {
      module: ModuleKind.CommonJS,
      target: ScriptTarget.ES2022,
    },
  }).outputText
}

function safeDownloadFileName(rawName: string): string {
  const cleaned = rawName.trim().replace(/[\\/:*?"<>|\x00-\x1F]/g, "_")
  const withoutTraversal = cleaned.split("/").join("_").split("..").join("_")
  return withoutTraversal.length > 0 ? withoutTraversal.substring(0, 255) : `download_${Date.now()}`
}

function createHarness(): TestHarness {
  const context: MockContext = {
    cacheDir: "/cache",
    filesDir: "/files",
    startAbility: vi.fn().mockResolvedValue(undefined),
  }
  const fileIo = {
    OpenMode: { READ_WRITE: 1, TRUNC: 2, CREATE: 4 },
    mkdirSync: vi.fn(),
    accessSync: vi.fn().mockReturnValue(true),
    unlinkSync: vi.fn(),
    rmdirSync: vi.fn(),
  }
  const fileUri = { getUriFromPath: vi.fn((path: string) => `file://${path}`) }
  const hash = { hash: vi.fn().mockResolvedValue(expectedHash) }
  const createSession = vi.fn()
  const dispatch = vi.fn()
  const exportFileWithPicker = vi.fn()
  const cjsModule = { exports: {} as Record<string, unknown> }

  function load(id: string): unknown {
    if (id === "@kit.AbilityKit") {
      return { wantConstant: { Flags: { FLAG_AUTH_READ_URI_PERMISSION: 8 } } }
    }
    if (id === "@kit.ArkTS") return { util: { Base64Helper: class {} } }
    if (id === "@kit.CoreFileKit") return { fileIo, fileUri, hash }
    if (id === "@kit.RemoteCommunicationKit") return { rcp: { createSession } }
    if (id === "../NativeState") return { NativeState: { dispatch } }
    if (id === "./FileExporter") return { exportFileWithPicker, safeDownloadFileName }
    if (id === "./NativeCapability") {
      return {
        requiredString(payload: Record<string, unknown>, key: string): string {
          const value = payload[key]
          if (typeof value !== "string" || value.length === 0) {
            throw new Error(`${key} must be a non-empty string`)
          }
          return value
        },
        writeBytes: vi.fn(),
      }
    }
    throw new Error(`Unexpected import: ${id}`)
  }

  runInNewContext(transpile(filesCapabilityUrl), {
    module: cjsModule,
    exports: cjsModule.exports,
    require: load,
  })
  const FilesCapability = cjsModule.exports.FilesCapability as new (
    context: MockContext
  ) => Capability
  return {
    capability: new FilesCapability(context),
    context,
    createSession,
    dispatch,
    exportFileWithPicker,
    fileIo,
    fileUri,
    hash,
  }
}

function mockDownload(
  harness: TestHarness,
  options: {
    statusCode?: number
    error?: Error
    onProgress?: (progress: ProgressHandler, session: MockSession) => void
  } = {}
): MockSession {
  const session: MockSession = {
    downloadToFile: vi.fn(),
    cancel: vi.fn(),
    close: vi.fn(),
  }
  harness.createSession.mockImplementation((configuration: SessionConfiguration) => {
    session.downloadToFile.mockImplementation(async () => {
      options.onProgress?.(
        configuration.requestConfiguration.tracing.httpEventsHandler.onDownloadProgress,
        session
      )
      if (options.error) throw options.error
      return { statusCode: options.statusCode ?? 200 }
    })
    return session
  })
  return session
}

const validDownload = {
  url: "https://example.com/releases/release.hap",
  sha256: expectedHash,
  fileName: "release.hap",
}

describe("FilesCapability downloadFile", () => {
  it("exposes the generic native.files methods", () => {
    const harness = createHarness()

    expect(harness.capability.descriptor).toEqual({
      id: "native.files",
      version: 1,
      methods: [
        "saveImageToGallery",
        "exportTextFile",
        "downloadFile",
        "openFile",
        "exportFile",
        "clearDirectory",
      ],
    })
  })

  it.each([
    [{ ...validDownload, url: "http://example.com/release.hap" }, /url must use https/],
    [{ ...validDownload, sha256: "ABC" }, /Invalid sha256/],
    [{ ...validDownload, sha256: expectedHash.toUpperCase() }, /Invalid sha256/],
  ])("validates the URL and SHA-256", async (payload, error) => {
    const harness = createHarness()

    await expect(harness.capability.invoke("downloadFile", payload)).rejects.toThrow(error)
    expect(harness.createSession).not.toHaveBeenCalled()
  })

  it("downloads with bounded transfers and emits clamped, deduplicated progress", async () => {
    const harness = createHarness()
    harness.fileIo.accessSync.mockReturnValue(false)
    const session = mockDownload(harness, {
      onProgress(progress) {
        progress(200, -100)
        progress(200, 0)
        progress(200, 100)
        progress(200, 100)
        progress(200, 400)
      },
    })

    const result = await harness.capability.invoke("downloadFile", validDownload)

    expect(result).toEqual({ path: "/cache/orahako_downloads/release.hap" })
    expect(harness.fileIo.mkdirSync).toHaveBeenCalledWith("/cache/orahako_downloads", true)
    expect(session.downloadToFile).toHaveBeenCalledWith(validDownload.url, {
      kind: "file",
      file: "/cache/orahako_downloads/release.hap",
    })
    const configuration = harness.createSession.mock.calls[0][0] as SessionConfiguration
    expect(configuration.requestConfiguration.transfer).toEqual({
      autoRedirect: true,
      timeout: { connectMs: 10000, transferMs: 120000 },
    })
    expect(harness.dispatch.mock.calls).toEqual([
      [
        "capabilityEvent",
        expect.objectContaining({
          capabilityId: "native.files",
          event: "downloadProgress",
          data: { percent: 0 },
        }),
      ],
      [
        "capabilityEvent",
        expect.objectContaining({
          capabilityId: "native.files",
          event: "downloadProgress",
          data: { percent: 50 },
        }),
      ],
      [
        "capabilityEvent",
        expect.objectContaining({
          capabilityId: "native.files",
          event: "downloadProgress",
          data: { percent: 100 },
        }),
      ],
    ])
    expect(harness.hash.hash).toHaveBeenCalledWith("/cache/orahako_downloads/release.hap", "sha256")
    expect(session.close).toHaveBeenCalledOnce()
    expect(harness.fileIo.unlinkSync).not.toHaveBeenCalled()
  })

  it("reuses an existing downloads directory and removes stale target files before downloading", async () => {
    const harness = createHarness()
    harness.fileIo.accessSync.mockReturnValue(true)
    mockDownload(harness)

    const result = await harness.capability.invoke("downloadFile", validDownload)

    expect(result).toEqual({ path: "/cache/orahako_downloads/release.hap" })
    expect(harness.fileIo.mkdirSync).not.toHaveBeenCalled()
    expect(harness.fileIo.unlinkSync).toHaveBeenCalledWith("/cache/orahako_downloads/release.hap")
  })

  it("deletes a downloaded file when its SHA-256 does not match", async () => {
    const harness = createHarness()
    harness.hash.hash.mockResolvedValue("b".repeat(64))
    mockDownload(harness)

    await expect(harness.capability.invoke("downloadFile", validDownload)).rejects.toThrow(
      /SHA-256 mismatch/
    )
    expect(harness.fileIo.unlinkSync).toHaveBeenCalledWith("/cache/orahako_downloads/release.hap")
  })

  it("rejects non-2xx responses and removes the partial file", async () => {
    const harness = createHarness()
    mockDownload(harness, { statusCode: 404 })

    await expect(harness.capability.invoke("downloadFile", validDownload)).rejects.toThrow(
      /HTTP 404/
    )
    expect(harness.fileIo.unlinkSync).toHaveBeenCalledWith("/cache/orahako_downloads/release.hap")
    expect(harness.hash.hash).not.toHaveBeenCalled()
  })

  it("cancels downloads that exceed 256 MiB", async () => {
    const harness = createHarness()
    const session = mockDownload(harness, {
      onProgress(progress) {
        progress(maxDownloadBytes + 1, maxDownloadBytes + 1)
      },
    })

    await expect(harness.capability.invoke("downloadFile", validDownload)).rejects.toThrow(
      /Download exceeds 256 MiB/
    )
    expect(session.cancel).toHaveBeenCalledOnce()
    expect(harness.fileIo.unlinkSync).toHaveBeenCalledWith("/cache/orahako_downloads/release.hap")
    expect(harness.hash.hash).not.toHaveBeenCalled()
  })
})

describe("FilesCapability openFile", () => {
  it.each([
    "/cache/other/release.hap",
    "/cache/orahako_downloads/../release.hap",
    "/cache/orahako_downloads",
  ])("rejects a path outside the download directory: %s", async (path) => {
    const harness = createHarness()

    await expect(harness.capability.invoke("openFile", { path })).rejects.toThrow(
      /strictly inside orahako_downloads/
    )
    expect(harness.context.startAbility).not.toHaveBeenCalled()
  })

  it("opens a downloaded file through the system viewData action", async () => {
    const harness = createHarness()
    const path = "/cache/orahako_downloads/release.hap"

    const result = await harness.capability.invoke("openFile", {
      path,
      mimeType: "openharmony.hap",
    })

    expect(result).toEqual({ opened: true })
    expect(harness.fileUri.getUriFromPath).toHaveBeenCalledWith(path)
    const want = harness.context.startAbility.mock.calls[0][0] as Record<string, unknown>
    expect(want).toEqual({
      action: "ohos.want.action.viewData",
      entities: ["entity.system.default"],
      uri: "file:///cache/orahako_downloads/release.hap",
      flags: 8,
      type: "openharmony.hap",
    })
    expect(want).not.toHaveProperty("bundleName")
  })
})

describe("FilesCapability exportFile", () => {
  it("rejects a path outside the download directory", async () => {
    const harness = createHarness()

    await expect(
      harness.capability.invoke("exportFile", { path: "/cache/other/release.hap" })
    ).rejects.toThrow(/strictly inside orahako_downloads/)
    expect(harness.exportFileWithPicker).not.toHaveBeenCalled()
  })

  it("returns the selected URI after a successful save", async () => {
    const harness = createHarness()
    const path = "/cache/orahako_downloads/release.hap"
    harness.exportFileWithPicker.mockResolvedValue("file://documents/release.hap")

    const result = await harness.capability.invoke("exportFile", { path })

    expect(result).toEqual({ saved: true, uri: "file://documents/release.hap" })
    expect(harness.exportFileWithPicker).toHaveBeenCalledWith(
      harness.context,
      path,
      "release.hap",
      true
    )
  })

  it("returns an unsaved result when the picker is canceled", async () => {
    const harness = createHarness()
    harness.exportFileWithPicker.mockResolvedValue("")

    const result = await harness.capability.invoke("exportFile", {
      path: "/cache/orahako_downloads/release.hap",
    })

    expect(result).toEqual({ saved: false, uri: "" })
  })
})

describe("FilesCapability cleanup", () => {
  it.each([true, false])("clears the download directory when present: %s", async (exists) => {
    const harness = createHarness()
    harness.fileIo.accessSync.mockReturnValue(exists)

    const result = await harness.capability.invoke("clearDirectory")

    expect(result).toEqual({ cleared: true })
    expect(harness.fileIo.rmdirSync).toHaveBeenCalledTimes(exists ? 1 : 0)
    if (exists) {
      expect(harness.fileIo.rmdirSync).toHaveBeenCalledWith("/cache/orahako_downloads")
    }
  })

  it("cancels the active session on dispose and rejects later downloads", async () => {
    const harness = createHarness()
    const session: MockSession = {
      downloadToFile: vi.fn(),
      cancel: vi.fn(),
      close: vi.fn(),
    }
    const deferred = Promise.withResolvers<never>()
    session.downloadToFile.mockReturnValue(deferred.promise)
    session.cancel.mockImplementation(() => deferred.reject(new Error("Canceled")))
    harness.createSession.mockReturnValue(session)
    const pending = harness.capability.invoke("downloadFile", validDownload)
    const rejection = expect(pending).rejects.toThrow(/Canceled/)

    harness.capability.dispose()

    await rejection
    expect(session.cancel).toHaveBeenCalledOnce()
    expect(session.close).toHaveBeenCalledOnce()
    await expect(harness.capability.invoke("downloadFile", validDownload)).rejects.toThrow(
      /disposed/
    )
  })
})

describe("exportFileWithPicker", () => {
  function createExporter() {
    const save = vi.fn()
    const openSync = vi.fn().mockReturnValue({ fd: 1 })
    const closeSync = vi.fn()
    const copyFile = vi.fn().mockResolvedValue(undefined)
    const options: Array<{
      newFileNames: string[]
      fileSuffixChoices?: string[]
    }> = []
    class DocumentSaveOptions {
      newFileNames: string[] = []
      fileSuffixChoices?: string[]

      constructor() {
        options.push(this)
      }
    }
    class DocumentViewPicker {
      save(): Promise<string[]> {
        return save()
      }
    }
    const cjsModule = { exports: {} as Record<string, unknown> }
    runInNewContext(transpile(fileExporterUrl), {
      module: cjsModule,
      exports: cjsModule.exports,
      require(id: string) {
        if (id === "@kit.AbilityKit") return {}
        if (id === "@kit.CoreFileKit") {
          return {
            fileIo: {
              OpenMode: { READ_WRITE: 1, TRUNC: 2 },
              openSync,
              closeSync,
              copyFile,
            },
            picker: { DocumentSaveOptions, DocumentViewPicker },
          }
        }
        throw new Error(`Unexpected import: ${id}`)
      },
    })
    return {
      exportFileWithPicker: cjsModule.exports.exportFileWithPicker as (
        context: MockContext,
        sourcePath: string,
        fileName: string,
        allowCancel?: boolean
      ) => Promise<string>,
      options,
      save,
      openSync,
    }
  }

  it("returns an empty URI when cancellation is allowed", async () => {
    const exporter = createExporter()
    exporter.save.mockResolvedValue([])

    await expect(
      exporter.exportFileWithPicker({} as MockContext, "/cache/source.hap", "source.hap", true)
    ).resolves.toBe("")
    expect(exporter.openSync).not.toHaveBeenCalled()
  })

  it("does not add suffix choices for a complete HAP filename", async () => {
    const exporter = createExporter()
    exporter.save.mockResolvedValue(["file://documents/release.hap"])

    await expect(
      exporter.exportFileWithPicker({} as MockContext, "/cache/release.hap", "release.hap", true)
    ).resolves.toBe("file://documents/release.hap")
    expect(exporter.options[0].fileSuffixChoices).toBeUndefined()
  })
})
