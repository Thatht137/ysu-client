import type { LocalMediaNativeFs } from "./media"

export const NATIVE_HOST_BRIDGE_GLOBAL_KEY = "__ORAHAKO_NATIVE_HOST__" as const

export type HostPlatform = "web" | "android" | "ios" | "harmony" | "desktop" | (string & {})

export interface NativeBridgeListenerHandle {
  remove(): Promise<void>
}

export interface NativeCapabilityDescriptor {
  readonly id: string
  readonly version: number
  readonly methods: readonly string[]
  readonly config?: Readonly<Record<string, unknown>>
}

export interface NativeCapabilityEvent {
  readonly capabilityId: string
  readonly event: string
  readonly data: Record<string, unknown>
}

export interface NativeCapabilityLease {
  readonly token: string
  readonly id: string
  readonly version: number
  readonly dependencies: readonly string[]
}

export interface NativeHostHttpRequest {
  readonly url: string
  readonly method: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string | FormData
  readonly responseType?: "text" | "json" | "arraybuffer" | "blob"
  readonly connectTimeout?: number
  readonly readTimeout?: number
  readonly followRedirects?: boolean
  readonly signal?: AbortSignal
}

export interface NativeHostHttpResponse {
  readonly status: number
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly data: unknown
}

export interface NativeHostAppInfo {
  readonly name: string
  readonly id: string
  readonly version: string
  readonly build: string
}

export interface NativeHostDeviceInfo {
  readonly operatingSystem?: string
  readonly osVersion?: string
  readonly manufacturer?: string
  readonly model?: string
  readonly webViewVersion?: string
  readonly androidSDKVersion?: number
}

export interface NativeHostCapabilitiesBridge {
  getSupportedAbis(): Promise<{ supportedAbis: string[] }>
  describe(): Promise<{ capabilities: NativeCapabilityDescriptor[] }>
  acquire(options: { id: string }): Promise<NativeCapabilityLease>
  release(options: { token: string }): Promise<{ released: boolean }>
  invoke<T = Record<string, unknown>>(options: {
    id: string
    method: string
    payload?: Record<string, unknown>
  }): Promise<T>
  addEventListener(
    listener: (event: NativeCapabilityEvent) => void
  ): Promise<NativeBridgeListenerHandle>
}

export interface NativeHostBridge {
  readonly platform: HostPlatform
  readonly isNative: boolean
  readonly platformLabel?: string
  /** When `false`, missing composition capabilities degrade gracefully via `capabilities.has()`. Defaults to `true`. */
  readonly strictCapabilityProfile?: boolean
  readonly capabilities: NativeHostCapabilitiesBridge
  readonly http?: {
    request(req: NativeHostHttpRequest): Promise<NativeHostHttpResponse>
    clearNativeCookies?(): Promise<void>
  }
  readonly app?: {
    getInfo(): Promise<NativeHostAppInfo>
    getLaunchUrl(): Promise<{ readonly url?: string } | undefined>
    onUrlOpen(
      listener: (event: { readonly url: string }) => void
    ): Promise<NativeBridgeListenerHandle>
    onBackButton(
      listener: (event: { readonly canGoBack: boolean }) => void
    ): Promise<NativeBridgeListenerHandle>
    onStateChange(
      listener: (event: { readonly isActive: boolean }) => void
    ): Promise<NativeBridgeListenerHandle>
    exitApp(): Promise<void>
  }
  readonly device?: {
    getInfo(): Promise<NativeHostDeviceInfo>
  }
  readonly mediaFs?: LocalMediaNativeFs
}

declare global {
  var __ORAHAKO_NATIVE_HOST__: NativeHostBridge | undefined
}

const WEB_UNSUPPORTED = "Native capabilities are unavailable outside a native host"

export const WEB_HOST_BRIDGE: NativeHostBridge = {
  platform: "web",
  isNative: false,
  capabilities: {
    async getSupportedAbis() {
      return { supportedAbis: [] }
    },
    async describe() {
      return { capabilities: [] }
    },
    async acquire() {
      throw new Error(WEB_UNSUPPORTED)
    },
    async release() {
      return { released: false }
    },
    async invoke<T>(): Promise<T> {
      throw new Error(WEB_UNSUPPORTED)
    },
    async addEventListener() {
      return { remove: async () => {} }
    },
  },
}

let bridgeOverride: NativeHostBridge | null = null
const bridgeResetHooks = new Set<() => void>()

/** @internal Keeps bridge-dependent SDK caches isolated across host replacements. */
export function registerNativeHostBridgeResetHook(hook: () => void): void {
  bridgeResetHooks.add(hook)
}

export function registerNativeHostBridge(bridge: NativeHostBridge | null): void {
  bridgeOverride = bridge
  for (const hook of bridgeResetHooks) hook()
}

export function getNativeHostBridge(): NativeHostBridge {
  if (bridgeOverride) return bridgeOverride
  const installed = globalThis.__ORAHAKO_NATIVE_HOST__
  return typeof installed === "object" && installed !== null ? installed : WEB_HOST_BRIDGE
}

export function isNativeHost(): boolean {
  return getNativeHostBridge().isNative
}

export function getHostPlatform(): HostPlatform {
  return getNativeHostBridge().platform
}
