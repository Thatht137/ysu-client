import {
  definePlugin,
  PLUGIN_API_VERSION,
  PLUGIN_SERVICE_SCOPE,
  type Context,
  type PluginBlobUsage,
  type PluginKeyValueStorage,
  type PluginManifest,
  type PluginStorageService,
  type ScopedPluginService,
} from "@orahako/sdk"
import {
  createLocalStorageAdapter,
  createSecureStorageAdapter,
  type SecureStorageAdapterOptions,
  type WebStorageLike,
} from "./adapters"
import {
  blobQuotaBytes,
  createIndexedDbBlobBackend,
  createNamespacedBlobStorage,
  type PluginBlobBackend,
} from "./blobs"

export {
  createLocalStorageAdapter,
  createSecureStorageAdapter,
  type SecureStorageAdapterOptions,
  type WebStorageLike,
}
export {
  createIndexedDbBlobBackend,
  createMemoryBlobBackend,
  createNamespacedBlobStorage,
  type PluginBlobBackend,
  type PluginBlobBackendUsage,
} from "./blobs"

export interface ScopedStorageAdapters {
  readonly local?: PluginKeyValueStorage
  readonly secure?: PluginKeyValueStorage
  readonly blobs?: PluginBlobBackend
  readonly blobQuotaMB?: number
}

export function formatPluginStorageKey(pluginId: string, key: string): string {
  const normalizedId = pluginId.trim()
  if (!normalizedId) {
    throw new Error("Plugin ID must be a non-empty string for scoped storage")
  }
  return `orahako-plugin:${normalizedId}:${key}`
}

function createNamespacedKeyValueStorage(
  pluginId: string,
  backend: PluginKeyValueStorage
): PluginKeyValueStorage {
  const normalizedId = pluginId.trim()
  if (!normalizedId) {
    throw new Error("Plugin ID must be a non-empty string for scoped storage")
  }
  return {
    getItem: (key: string) => backend.getItem(formatPluginStorageKey(normalizedId, key)),
    setItem: (key: string, value: string) =>
      backend.setItem(formatPluginStorageKey(normalizedId, key), value),
    removeItem: (key: string) => backend.removeItem(formatPluginStorageKey(normalizedId, key)),
  }
}

/** Constructs key-value and binary storage strictly scoped to one plugin identity. */
export function createScopedStorage(
  pluginId: string,
  adapters?: ScopedStorageAdapters
): PluginStorageService {
  const localBackend = adapters?.local ?? createLocalStorageAdapter()
  const secureBackend = adapters?.secure ?? createSecureStorageAdapter()
  const blobBackend = adapters?.blobs ?? createIndexedDbBlobBackend()
  return {
    local: createNamespacedKeyValueStorage(pluginId, localBackend),
    secure: createNamespacedKeyValueStorage(pluginId, secureBackend),
    blobs: createNamespacedBlobStorage(
      pluginId,
      blobBackend,
      blobQuotaBytes(adapters?.blobQuotaMB ?? 0)
    ),
  }
}

export class NamespacedStorageService implements ScopedPluginService<PluginStorageService> {
  private readonly localBackend: PluginKeyValueStorage
  private readonly secureBackend: PluginKeyValueStorage
  private readonly blobBackend: PluginBlobBackend

  constructor(adapters?: ScopedStorageAdapters) {
    this.localBackend = adapters?.local ?? createLocalStorageAdapter()
    this.secureBackend = adapters?.secure ?? createSecureStorageAdapter()
    this.blobBackend = adapters?.blobs ?? createIndexedDbBlobBackend()
  }

  [PLUGIN_SERVICE_SCOPE](_ctx: Context, manifest: PluginManifest): PluginStorageService {
    return createScopedStorage(manifest.id, {
      local: this.localBackend,
      secure: this.secureBackend,
      blobs: this.blobBackend,
      blobQuotaMB: manifest.blobQuotaMB ?? 0,
    })
  }

  async clearPluginBlobs(pluginId: string): Promise<void> {
    await this.blobBackend.clear(pluginId)
  }

  async getPluginBlobUsage(pluginId: string, quotaMB = 0): Promise<PluginBlobUsage> {
    return {
      ...(await this.blobBackend.usage(pluginId)),
      quotaBytes: blobQuotaBytes(quotaMB),
    }
  }
}

export const storageRuntimePlugin = definePlugin({
  manifest: {
    id: "orahako.runtime.storage",
    name: "Namespaced storage",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    entry: "index.js",
    provides: ["storage"],
  },
  apply(ctx) {
    ctx.set("storage", new NamespacedStorageService())
  },
})
