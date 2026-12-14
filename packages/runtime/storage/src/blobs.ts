import type {
  PluginBlobMeta,
  PluginBlobPutOptions,
  PluginBlobStorage,
  PluginBlobUsage,
} from "@orahako/sdk"

const DATABASE_VERSION = 1
const STORE_NAME = "blobs"
const PLUGIN_INDEX = "byPlugin"
const MIB = 1024 * 1024

export type PluginBlobBackendUsage = Omit<PluginBlobUsage, "quotaBytes">

export interface PluginBlobBackend {
  put(
    pluginId: string,
    key: string,
    data: Blob,
    options?: PluginBlobPutOptions
  ): Promise<PluginBlobMeta>
  get(pluginId: string, key: string): Promise<Blob | null>
  stat(pluginId: string, key: string): Promise<PluginBlobMeta | null>
  delete(pluginId: string, key: string): Promise<void>
  list(pluginId: string, prefix?: string): Promise<readonly PluginBlobMeta[]>
  clear(pluginId: string): Promise<void>
  usage(pluginId: string): Promise<PluginBlobBackendUsage>
}

interface BlobRecord {
  readonly pluginId: string
  readonly key: string
  readonly blob: Blob
  readonly size: number
  readonly type: string
  readonly updatedAt: number
  readonly custom?: Readonly<Record<string, string | number | boolean>>
}

function recordMeta(record: BlobRecord): PluginBlobMeta {
  return {
    key: record.key,
    size: record.size,
    type: record.type,
    updatedAt: record.updatedAt,
    ...(record.custom ? { custom: record.custom } : {}),
  }
}

function summarize(records: readonly BlobRecord[]): PluginBlobBackendUsage {
  return {
    usedBytes: records.reduce((total, record) => total + record.size, 0),
    count: records.length,
  }
}

export function createMemoryBlobBackend(): PluginBlobBackend {
  const plugins = new Map<string, Map<string, BlobRecord>>()

  return {
    async put(pluginId, key, data, options) {
      const blob =
        options?.type !== undefined && options.type !== data.type
          ? new Blob([data], { type: options.type })
          : data
      let records = plugins.get(pluginId)
      if (!records) {
        records = new Map()
        plugins.set(pluginId, records)
      }
      const record: BlobRecord = {
        pluginId,
        key,
        blob,
        size: blob.size,
        type: blob.type,
        updatedAt: Date.now(),
        ...(options?.custom ? { custom: { ...options.custom } } : {}),
      }
      records.set(key, record)
      return recordMeta(record)
    },
    async get(pluginId, key) {
      return plugins.get(pluginId)?.get(key)?.blob ?? null
    },
    async stat(pluginId, key) {
      const record = plugins.get(pluginId)?.get(key)
      return record ? recordMeta(record) : null
    },
    async delete(pluginId, key) {
      const records = plugins.get(pluginId)
      records?.delete(key)
      if (records?.size === 0) plugins.delete(pluginId)
    },
    async list(pluginId, prefix = "") {
      return [...(plugins.get(pluginId)?.values() ?? [])]
        .filter((record) => record.key.startsWith(prefix))
        .sort((left, right) => left.key.localeCompare(right.key))
        .map(recordMeta)
    },
    async clear(pluginId) {
      plugins.delete(pluginId)
    },
    async usage(pluginId) {
      return summarize([...(plugins.get(pluginId)?.values() ?? [])])
    },
  }
}

function openDatabase(factory: IDBFactory, dbName: string): Promise<IDBDatabase> {
  const { promise, resolve, reject } = Promise.withResolvers<IDBDatabase>()
  const request = factory.open(dbName, DATABASE_VERSION)
  request.onupgradeneeded = () => {
    const database = request.result
    if (!database.objectStoreNames.contains(STORE_NAME)) {
      const store = database.createObjectStore(STORE_NAME, { keyPath: ["pluginId", "key"] })
      store.createIndex(PLUGIN_INDEX, "pluginId")
    }
  }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
  return promise
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>()
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
  return promise
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  transaction.oncomplete = () => resolve()
  transaction.onerror = () => reject(transaction.error)
  transaction.onabort = () => reject(transaction.error)
  return promise
}

async function withDatabase<T>(
  factory: IDBFactory,
  dbName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, transaction: IDBTransaction) => Promise<T>
): Promise<T> {
  const database = await openDatabase(factory, dbName)
  try {
    const transaction = database.transaction(STORE_NAME, mode)
    const done = transactionDone(transaction)
    const result = await operation(transaction.objectStore(STORE_NAME), transaction)
    await done
    return result
  } finally {
    database.close()
  }
}

export function createIndexedDbBlobBackend(
  options: { readonly dbName?: string; readonly factory?: IDBFactory } = {}
): PluginBlobBackend {
  const factory = options.factory ?? globalThis.indexedDB
  if (!factory) return createMemoryBlobBackend()
  const dbName = options.dbName ?? "orahako-plugin-blobs"

  return {
    put(pluginId, key, data, putOptions) {
      return withDatabase(factory, dbName, "readwrite", async (store) => {
        const blob =
          putOptions?.type !== undefined && putOptions.type !== data.type
            ? new Blob([data], { type: putOptions.type })
            : data
        const record: BlobRecord = {
          pluginId,
          key,
          blob,
          size: blob.size,
          type: blob.type,
          updatedAt: Date.now(),
          ...(putOptions?.custom ? { custom: { ...putOptions.custom } } : {}),
        }
        store.put(record)
        return recordMeta(record)
      })
    },
    async get(pluginId, key) {
      const record = await withDatabase(factory, dbName, "readonly", (store) =>
        requestResult(store.get([pluginId, key]) as IDBRequest<BlobRecord | undefined>)
      )
      return record?.blob ?? null
    },
    async stat(pluginId, key) {
      const record = await withDatabase(factory, dbName, "readonly", (store) =>
        requestResult(store.get([pluginId, key]) as IDBRequest<BlobRecord | undefined>)
      )
      return record ? recordMeta(record) : null
    },
    delete(pluginId, key) {
      return withDatabase(factory, dbName, "readwrite", async (store) => {
        store.delete([pluginId, key])
      })
    },
    async list(pluginId, prefix = "") {
      const records = await withDatabase(factory, dbName, "readonly", (store) =>
        requestResult(
          store.index(PLUGIN_INDEX).getAll(IDBKeyRange.only(pluginId)) as IDBRequest<BlobRecord[]>
        )
      )
      return records
        .filter((record) => record.key.startsWith(prefix))
        .sort((left, right) => left.key.localeCompare(right.key))
        .map(recordMeta)
    },
    async clear(pluginId) {
      await withDatabase(factory, dbName, "readwrite", async (store) => {
        const request = store.index(PLUGIN_INDEX).openCursor(IDBKeyRange.only(pluginId))
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) return
          cursor.delete()
          cursor.continue()
        }
      })
    },
    async usage(pluginId) {
      const records = await withDatabase(factory, dbName, "readonly", (store) =>
        requestResult(
          store.index(PLUGIN_INDEX).getAll(IDBKeyRange.only(pluginId)) as IDBRequest<BlobRecord[]>
        )
      )
      return summarize(records)
    },
  }
}

function normalizeBlob(
  data: Blob | ArrayBuffer | Uint8Array,
  options?: PluginBlobPutOptions
): Blob {
  const type = options?.type ?? (data instanceof Blob ? data.type : "")
  if (data instanceof Blob && type === data.type) return data
  return new Blob([data as BlobPart], { type })
}

export function createNamespacedBlobStorage(
  pluginId: string,
  backend: PluginBlobBackend,
  quotaBytes: number
): PluginBlobStorage {
  let mutations = Promise.resolve()
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = mutations.then(operation)
    mutations = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }
  const assertKey = (key: string): void => {
    if (!key.trim()) throw new Error("Blob key must be a non-empty string")
  }

  return {
    put(key, data, options) {
      if (!key.trim()) return Promise.reject(new Error("Blob key must be a non-empty string"))
      if (quotaBytes <= 0) {
        return Promise.reject(
          new Error(`Plugin "${pluginId}" does not declare blobQuotaMB in manifest`)
        )
      }
      return enqueue(async () => {
        const blob = normalizeBlob(data, options)
        const [usage, existing] = await Promise.all([
          backend.usage(pluginId),
          backend.stat(pluginId, key),
        ])
        const nextUsedBytes = usage.usedBytes - (existing?.size ?? 0) + blob.size
        if (nextUsedBytes > quotaBytes) {
          throw new Error(
            `Plugin "${pluginId}" blob quota exceeded: ${nextUsedBytes} > ${quotaBytes} bytes`
          )
        }
        return backend.put(pluginId, key, blob, options)
      })
    },
    async get(key) {
      assertKey(key)
      return backend.get(pluginId, key)
    },
    async stat(key) {
      assertKey(key)
      return backend.stat(pluginId, key)
    },
    delete(key) {
      if (!key.trim()) return Promise.reject(new Error("Blob key must be a non-empty string"))
      return enqueue(() => backend.delete(pluginId, key))
    },
    list(prefix) {
      return backend.list(pluginId, prefix)
    },
    clear() {
      return enqueue(() => backend.clear(pluginId))
    },
    async usage() {
      return { ...(await backend.usage(pluginId)), quotaBytes }
    },
  }
}

export function blobQuotaBytes(quotaMB: number): number {
  return quotaMB * MIB
}
