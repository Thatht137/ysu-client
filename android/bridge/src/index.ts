import type { AppPlugin } from "@capacitor/app"
import type { CapacitorGlobal, HttpOptions } from "@capacitor/core"
import type { DevicePlugin } from "@capacitor/device"
import type { Directory, FilesystemPlugin } from "@capacitor/filesystem"
import type {
  NativeBridgeListenerHandle,
  NativeCapabilityEvent,
  NativeHostBridge,
  NativeHostCapabilitiesBridge,
  NativeHostHttpRequest,
  NativeHostHttpResponse,
} from "@orahako/sdk"

const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8"
const DEFAULT_ACCEPT_LANGUAGE = "zh-CN,zh;q=0.9,en;q=0.8"
const FILESYSTEM_DATA_DIRECTORY = "DATA" as Directory

interface CapacitorHttpResponse {
  readonly data: unknown
  readonly status: number
  readonly headers?: Readonly<Record<string, unknown>>
  readonly url?: string
}

interface CapacitorHttpBridge {
  request(options: HttpOptions): Promise<CapacitorHttpResponse>
}

interface CapacitorCookiesBridge {
  clearAllCookies(): Promise<void>
}

interface CapacitorHostGlobal extends CapacitorGlobal {
  readonly Plugins?: {
    readonly OrahakoNative?: CapacitorNativeCompanion
    readonly App?: AppPlugin
    readonly Device?: DevicePlugin
    readonly Filesystem?: FilesystemPlugin
    readonly CapacitorHttp?: CapacitorHttpBridge
    readonly CapacitorCookies?: CapacitorCookiesBridge
  }
}

type CapacitorNativeCompanion = Omit<NativeHostCapabilitiesBridge, "addEventListener"> & {
  addListener(
    eventName: "capabilityEvent",
    listener: (event: NativeCapabilityEvent) => void
  ): Promise<NativeBridgeListenerHandle>
}

function getCapacitor(): CapacitorHostGlobal {
  const value: unknown = Reflect.get(globalThis, "Capacitor")
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    throw new Error("Capacitor native bridge is not available")
  }
  return value as CapacitorHostGlobal
}

function getPlugin<T>(name: string): T {
  const plugins = getCapacitor().Plugins
  const plugin: unknown = plugins ? Reflect.get(plugins, name) : undefined
  if ((typeof plugin !== "object" && typeof plugin !== "function") || plugin === null) {
    throw new Error(`Capacitor plugin ${name} is not available`)
  }
  return plugin as T
}

function getNativeCompanion(): CapacitorNativeCompanion {
  return getPlugin<CapacitorNativeCompanion>("OrahakoNative")
}

function getApp(): AppPlugin {
  return getPlugin<AppPlugin>("App")
}

function getDevice(): DevicePlugin {
  return getPlugin<DevicePlugin>("Device")
}

function getFilesystem(): FilesystemPlugin {
  return getPlugin<FilesystemPlugin>("Filesystem")
}

function defaultUserAgent(): string {
  return typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
    ? navigator.userAgent
    : ""
}

function getWebEngineVersion(webViewVersion: string): string {
  const normalizedVersion = webViewVersion.trim()
  if (normalizedVersion) return normalizedVersion
  return defaultUserAgent().match(/Chrome\/(\d+[\d.]*)/)?.[1] ?? ""
}

function hasHeader(headers: Readonly<Record<string, string>>, name: string): boolean {
  const lower = name.toLowerCase()
  return Object.keys(headers).some((key) => key.toLowerCase() === lower)
}

type CapacitorFormDataEntry =
  | { readonly type: "string"; readonly key: string; readonly value: string }
  | {
      readonly type: "base64File"
      readonly key: string
      readonly value: string
      readonly fileName: string
      readonly contentType: string
    }

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

async function serializeCapacitorFormData(form: FormData): Promise<CapacitorFormDataEntry[]> {
  const entries: CapacitorFormDataEntry[] = []
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") {
      entries.push({ type: "string", key, value })
    } else {
      const bytes = new Uint8Array(await value.arrayBuffer())
      const fileName =
        "name" in value && typeof value.name === "string" && value.name.length > 0
          ? value.name
          : "file"
      entries.push({
        type: "base64File",
        key,
        value: bytesToBase64(bytes),
        fileName,
        contentType: value.type || "application/octet-stream",
      })
    }
  }
  return entries
}

/** Rejects immediately on abort while safely observing the uncancellable native call. */
function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) {
    return Promise.reject(new DOMException("The operation was aborted.", "AbortError"))
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(new DOMException("The operation was aborted.", "AbortError"))
    }
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      }
    )
  })
}

async function request(req: NativeHostHttpRequest): Promise<NativeHostHttpResponse> {
  const http = getCapacitor().Plugins?.CapacitorHttp
  if (typeof http?.request !== "function") {
    throw new Error("CapacitorHttp not available")
  }
  if (req.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError")
  }

  const allowsBody = req.method !== "GET" && req.method !== "HEAD"
  const requestBody = allowsBody ? req.body : undefined
  const isFormData = typeof FormData !== "undefined" && requestBody instanceof FormData
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (isFormData && key.toLowerCase() === "content-type") continue
    headers[key] = value
  }
  if (isFormData) headers["Content-Type"] = "multipart/form-data"
  if (!hasHeader(headers, "User-Agent")) {
    const userAgent = defaultUserAgent()
    if (userAgent) headers["User-Agent"] = userAgent
  }
  if (!hasHeader(headers, "Accept")) headers["Accept"] = DEFAULT_ACCEPT
  if (!hasHeader(headers, "Accept-Language")) {
    headers["Accept-Language"] = DEFAULT_ACCEPT_LANGUAGE
  }

  const options: HttpOptions = {
    method: req.method,
    url: req.url,
    headers,
    connectTimeout: req.connectTimeout ?? DEFAULT_TIMEOUT_MS,
    readTimeout: req.readTimeout ?? DEFAULT_TIMEOUT_MS,
    disableRedirects: req.followRedirects === false,
    responseType: req.responseType ?? "text",
    ...(isFormData
      ? {
          dataType: "formData",
          data: await serializeCapacitorFormData(requestBody),
        }
      : requestBody !== undefined
        ? { data: requestBody }
        : {}),
  }

  if (req.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError")
  }

  const response = await raceWithAbort(http.request(options), req.signal)
  const rawHeaders = response.headers
  const normalizedHeaders: Record<string, string> = {}
  for (const [key, rawValue] of Object.entries(rawHeaders ?? {})) {
    if (Array.isArray(rawValue)) {
      normalizedHeaders[key.toLowerCase()] = rawValue
        .filter((item): item is string => typeof item === "string")
        .join(", ")
    } else if (typeof rawValue === "string") {
      normalizedHeaders[key.toLowerCase()] = rawValue
    }
  }

  return {
    status: response.status,
    url: response.url || req.url,
    headers: normalizedHeaders,
    data: response.data,
  }
}

async function clearNativeCookies(): Promise<void> {
  const cookies = getCapacitor().Plugins?.CapacitorCookies
  if (typeof cookies?.clearAllCookies === "function") {
    await cookies.clearAllCookies()
  }
}

/**
 * Creates the Android host adapter without touching Capacitor. Document-start
 * injection runs before Capacitor installs its own bridge, so every plugin and
 * global lookup is deliberately deferred until a method is invoked.
 */
export function createCapacitorHostBridge(): NativeHostBridge {
  return {
    platform: "android",
    isNative: true,
    platformLabel: "Android",
    capabilities: {
      getSupportedAbis: () => getNativeCompanion().getSupportedAbis(),
      describe: () => getNativeCompanion().describe(),
      acquire: (options) => getNativeCompanion().acquire(options),
      release: (options) => getNativeCompanion().release(options),
      invoke: <T = Record<string, unknown>>(options: {
        id: string
        method: string
        payload?: Record<string, unknown>
      }): Promise<T> => getNativeCompanion().invoke<T>(options),
      addEventListener: async (listener) =>
        getNativeCompanion().addListener("capabilityEvent", listener),
    },
    http: { request, clearNativeCookies },
    app: {
      getInfo: () => getApp().getInfo(),
      getLaunchUrl: () => getApp().getLaunchUrl(),
      onUrlOpen: async (listener) => getApp().addListener("appUrlOpen", listener),
      onBackButton: async (listener) => getApp().addListener("backButton", listener),
      onStateChange: async (listener) => getApp().addListener("appStateChange", listener),
      exitApp: () => getApp().exitApp(),
    },
    device: {
      getInfo: async () => {
        const info = await getDevice().getInfo()
        const webEngineVersion = getWebEngineVersion(info.webViewVersion)
        return {
          ...info,
          sdkApiVersion: info.androidSDKVersion,
          ...(webEngineVersion ? { webEngine: `WebView ${webEngineVersion}` } : {}),
        }
      },
    },
    mediaFs: {
      async writeBase64(path, base64Data) {
        await getFilesystem().writeFile({
          path,
          data: base64Data,
          directory: FILESYSTEM_DATA_DIRECTORY,
          recursive: true,
        })
      },
      async deleteFile(path) {
        await getFilesystem().deleteFile({ path, directory: FILESYSTEM_DATA_DIRECTORY })
      },
      async getFileUrl(path) {
        const { uri } = await getFilesystem().getUri({
          path,
          directory: FILESYSTEM_DATA_DIRECTORY,
        })
        return `${getCapacitor().convertFileSrc(uri)}?t=${Date.now()}`
      },
    },
  }
}
