import { createObservableSource, type ObservableSource } from "./observable"
import type {
  PluginBlobMeta,
  PluginBlobPutOptions,
  PluginBlobStorage,
  PluginBlobUsage,
} from "./services"

const RENDERABLE_URL_RE = /^(https?:|blob:|data:|capacitor:|file:)/i

export function isRenderableMediaUrl(value: string): boolean {
  return RENDERABLE_URL_RE.test(value)
}

interface MemoryBlobRecord {
  readonly blob: Blob
  readonly meta: PluginBlobMeta
}

function normalizeBlob(
  data: Blob | ArrayBuffer | Uint8Array,
  options?: PluginBlobPutOptions
): Blob {
  const type = options?.type ?? (data instanceof Blob ? data.type : "")
  if (data instanceof Blob && type === data.type) return data
  return new Blob([data as BlobPart], { type })
}

/** In-memory blob storage with the same quota and overwrite semantics as scoped host storage. */
export function createMemoryBlobStorage(
  options: { readonly quotaBytes?: number; readonly pluginId?: string } = {}
): PluginBlobStorage {
  const quotaBytes = options.quotaBytes ?? Number.POSITIVE_INFINITY
  const pluginId = options.pluginId
  const records = new Map<string, MemoryBlobRecord>()
  let usedBytes = 0

  const assertKey = (key: string): void => {
    if (!key.trim()) throw new Error("Blob key must be a non-empty string")
  }

  return {
    async put(key, data, putOptions) {
      assertKey(key)
      const blob = normalizeBlob(data, putOptions)
      const previous = records.get(key)
      const nextUsedBytes = usedBytes - (previous?.blob.size ?? 0) + blob.size
      if (nextUsedBytes > quotaBytes) {
        const owner = pluginId ? ` for plugin "${pluginId}"` : ""
        throw new Error(`Blob quota exceeded${owner}: ${nextUsedBytes} > ${quotaBytes} bytes`)
      }
      const meta: PluginBlobMeta = {
        key,
        size: blob.size,
        type: blob.type,
        updatedAt: Date.now(),
        ...(putOptions?.custom ? { custom: { ...putOptions.custom } } : {}),
      }
      records.set(key, { blob, meta })
      usedBytes = nextUsedBytes
      return meta
    },
    async get(key) {
      assertKey(key)
      return records.get(key)?.blob ?? null
    },
    async stat(key) {
      assertKey(key)
      return records.get(key)?.meta ?? null
    },
    async delete(key) {
      assertKey(key)
      const previous = records.get(key)
      if (!previous) return
      records.delete(key)
      usedBytes -= previous.blob.size
    },
    async list(prefix = "") {
      return [...records.values()]
        .filter((record) => record.meta.key.startsWith(prefix))
        .sort((left, right) => left.meta.key.localeCompare(right.meta.key))
        .map((record) => record.meta)
    },
    async clear() {
      records.clear()
      usedBytes = 0
    },
    async usage(): Promise<PluginBlobUsage> {
      return { usedBytes, quotaBytes, count: records.size }
    },
  }
}

export interface LocalMediaControllerOptions {
  readonly blobs: PluginBlobStorage
  readonly fileKey: string
}

function decodeDataUrlToBlob(dataUrl: string): Blob {
  const commaIndex = dataUrl.indexOf(",")
  if (commaIndex < 0) throw new Error("Invalid data URL")
  const meta = dataUrl.slice(0, commaIndex)
  const payload = dataUrl.slice(commaIndex + 1)
  const mimeType = /^data:([^;]+)/i.exec(meta)?.[1] ?? "image/jpeg"

  if (meta.includes(";base64")) {
    const binary = atob(payload)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return new Blob([bytes], { type: mimeType })
  }
  return new Blob([decodeURIComponent(payload)], { type: mimeType })
}

async function encodeBlobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ""
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize)
    for (let index = 0; index < slice.length; index += 1) {
      binary += String.fromCharCode(slice[index]!)
    }
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`
}

/** Presents one manifest-scoped blob as a renderable URL with safe ObjectURL lifecycles. */
export class LocalMediaController {
  readonly urlSource: ObservableSource<string | null>
  private readonly internalSource = createObservableSource<string | null>(null)
  private readonly blobs: PluginBlobStorage
  private readonly fileKey: string
  private activeObjectUrl: string | null = null
  private syncedToken: string | null = null
  private generation = 0
  private saveCounter = 0
  private disposed = false

  constructor(options: LocalMediaControllerOptions) {
    this.blobs = options.blobs
    this.fileKey = options.fileKey
    this.urlSource = {
      getSnapshot: this.internalSource.getSnapshot,
      subscribe: this.internalSource.subscribe,
    }
  }

  async saveBlob(blob: Blob): Promise<string> {
    const meta = await this.blobs.put(this.fileKey, blob)
    let token = String(meta.updatedAt)
    if (token === this.syncedToken) token = `${token}:${++this.saveCounter}`
    this.syncedToken = token
    const generation = ++this.generation
    await this.updateBlobUrl(blob, generation)
    return token
  }

  async saveDataUrl(dataUrl: string): Promise<string> {
    return this.saveBlob(decodeDataUrlToBlob(dataUrl))
  }

  async remove(): Promise<void> {
    this.generation += 1
    this.syncedToken = ""
    await this.blobs.delete(this.fileKey)
    if (!this.disposed) this.internalSource.set(null)
    this.revokeObjectUrl(this.activeObjectUrl)
    this.activeObjectUrl = null
  }

  async syncToken(token: string, options?: { readonly force?: boolean }): Promise<void> {
    if (!options?.force && this.syncedToken === token) return
    this.syncedToken = token
    const generation = ++this.generation
    if (!token) {
      if (!this.disposed) this.internalSource.set(null)
      this.revokeObjectUrl(this.activeObjectUrl)
      this.activeObjectUrl = null
      return
    }
    if (isRenderableMediaUrl(token)) {
      if (!this.disposed) this.internalSource.set(token)
      this.revokeObjectUrl(this.activeObjectUrl)
      this.activeObjectUrl = null
      return
    }

    const blob = await this.blobs.get(this.fileKey)
    if (this.disposed || generation !== this.generation) return
    if (!blob) {
      this.internalSource.set(null)
      this.revokeObjectUrl(this.activeObjectUrl)
      this.activeObjectUrl = null
      return
    }
    await this.updateBlobUrl(blob, generation)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.generation += 1
    this.syncedToken = null
    this.revokeObjectUrl(this.activeObjectUrl)
    this.activeObjectUrl = null
  }

  private async updateBlobUrl(blob: Blob, generation: number): Promise<void> {
    const loaded = await this.blobToUrl(blob)
    if (this.disposed || generation !== this.generation) {
      this.revokeObjectUrl(loaded.objectUrl)
      return
    }
    const previousObjectUrl = this.activeObjectUrl
    this.activeObjectUrl = loaded.objectUrl
    this.internalSource.set(loaded.url)
    if (previousObjectUrl && previousObjectUrl !== this.activeObjectUrl) {
      this.revokeObjectUrl(previousObjectUrl)
    }
  }

  private async blobToUrl(
    blob: Blob
  ): Promise<{ readonly url: string; readonly objectUrl: string | null }> {
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      const objectUrl = URL.createObjectURL(blob)
      return { url: objectUrl, objectUrl }
    }
    return { url: await encodeBlobToDataUrl(blob), objectUrl: null }
  }

  private revokeObjectUrl(objectUrl: string | null): void {
    if (objectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(objectUrl)
    }
  }
}
