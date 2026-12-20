import {
  createWidgetService,
  definePlugin,
  getHostPlatform,
  getNativeHostBridge,
  isNativeHost,
  loadNativeCapabilities,
  nativeCapabilities,
  PLUGIN_API_VERSION,
  type PluginNativeCapabilityService,
  type PluginNativeService,
} from "@orahako/sdk"

export { createWidgetService }
export {
  attachDeepLinkListener,
  attachNativeWebViewLifecycle,
  NATIVE_LIFECYCLE_RUNTIME_PLUGIN_ID,
  NATIVE_WEBVIEW_CAPABILITY,
  nativeLifecycleRuntimePlugin,
  parseDeepLink,
  type NativeAppUrlAdapter,
  type DeepLinkListenerOptions,
  type NativeLifecycleConfig,
  type NativeWebViewLifecycleOptions,
} from "./lifecycle"
export {
  createHapticsService,
  HAPTICS_RUNTIME_PLUGIN_ID,
  hapticsRuntimePlugin,
  hapticsStore,
  type HapticsState,
  type HapticsStore,
} from "./haptics"
export {
  createMotionService,
  MOTION_RUNTIME_PLUGIN_ID,
  motionRuntimePlugin,
  type DisposableMotionService,
  type MotionServiceOptions,
} from "./motion"
export {
  createMediaPlaybackService,
  MEDIA_PLAYBACK_RUNTIME_PLUGIN_ID,
  mediaPlaybackRuntimePlugin,
  type DisposableMediaPlaybackService,
  type MediaPlaybackServiceOptions,
} from "./media-playback"

export const NATIVE_FILES_CAPABILITY = "native.files@1"
export const NOTIFICATIONS_CORE_CAPABILITY = "notifications.core@1"

export interface NativeServiceOptions {
  readonly isNative?: () => boolean
  readonly capabilities?: PluginNativeCapabilityService
  readonly loadCapabilities?: () => Promise<unknown>
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize)
    for (let i = 0; i < slice.length; i++) {
      binary += String.fromCharCode(slice[i]!)
    }
  }
  return btoa(binary)
}

export function createNativeService(options: NativeServiceOptions = {}): PluginNativeService {
  const checkNative = options.isNative ?? isNativeHost
  const capabilities = options.capabilities ?? nativeCapabilities
  const ensureLoaded = options.loadCapabilities ?? loadNativeCapabilities

  const callNotifications = async <T>(
    method: string,
    payload: Record<string, unknown> = {}
  ): Promise<T | undefined> => {
    if (!checkNative()) return undefined
    await ensureLoaded()
    if (!capabilities.has(NOTIFICATIONS_CORE_CAPABILITY)) return undefined
    return capabilities.invoke<T>(NOTIFICATIONS_CORE_CAPABILITY, method, payload)
  }

  return {
    get isNative(): boolean {
      return checkNative()
    },
    get platform() {
      return getHostPlatform()
    },
    capabilities,
    onForeground(listener: () => void): () => void {
      let disposed = false
      const notify = () => {
        if (!disposed) listener()
      }
      const onVisibilityChange = () => {
        if (document.visibilityState === "visible") notify()
      }
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibilityChange)
      }

      let removeAppListener: (() => Promise<void>) | undefined
      const app = getNativeHostBridge().app
      if (app) {
        try {
          void Promise.resolve(
            app.onStateChange(({ isActive }) => {
              if (isActive) notify()
            })
          )
            .then(async (handle) => {
              if (!handle || typeof handle.remove !== "function") return
              if (disposed) {
                await handle.remove()
                return
              }
              removeAppListener = () => handle.remove()
            })
            .catch(() => {})
        } catch {
          // Non-standard host bridges must never break foreground subscription.
        }
      }

      return () => {
        disposed = true
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVisibilityChange)
        }
        const cleanup = removeAppListener
        removeAppListener = undefined
        if (cleanup) void cleanup().catch(() => {})
      }
    },
    async getDeviceInfo() {
      return getNativeHostBridge().device?.getInfo()
    },
    async saveImage(image: Blob, fileName?: string): Promise<{ uri: string }> {
      await ensureLoaded()
      const bytes = new Uint8Array(await image.arrayBuffer())
      const rawType = image.type?.split(";")[0]?.trim().toLowerCase() ?? ""
      let mimeType = rawType.startsWith("image/") ? rawType : ""
      if (!mimeType && fileName) {
        const ext = fileName.split(".").pop()?.toLowerCase()
        if (ext === "png") mimeType = "image/png"
        else if (ext === "webp") mimeType = "image/webp"
        else if (ext === "gif") mimeType = "image/gif"
      }
      if (!mimeType) mimeType = "image/jpeg"
      return capabilities.invoke<{ uri: string }>(NATIVE_FILES_CAPABILITY, "saveImageToGallery", {
        base64: encodeBytesToBase64(bytes),
        mimeType,
        ...(fileName !== undefined ? { fileName } : {}),
      })
    },
    async requestNotificationPermission(): Promise<boolean> {
      if (checkNative()) {
        const current = await callNotifications<{ granted?: boolean }>("checkPermissions")
        if (current?.granted === true) return true
        const requested = await callNotifications<{ granted?: boolean }>("requestPermissions")
        return requested?.granted === true
      }
      if (typeof Notification === "undefined") return false
      if (Notification.permission === "granted") return true
      if (Notification.permission === "denied") return false
      return (await Notification.requestPermission()) === "granted"
    },
    async requestExactAlarmPermission(): Promise<boolean> {
      if (!checkNative()) return false
      const current = await callNotifications<{ granted?: boolean }>("checkExactAlarmPermission")
      if (current?.granted === true) return true
      const requested = await callNotifications<{ granted?: boolean }>(
        "requestExactAlarmPermission"
      )
      return requested?.granted === true
    },
    async requestBatteryOptimizationExemption(): Promise<boolean> {
      if (!checkNative()) return false
      const current = await callNotifications<{ ignored?: boolean }>("checkBatteryOptimization")
      if (current?.ignored === true) return true
      const requested = await callNotifications<{ ignored?: boolean }>(
        "requestIgnoreBatteryOptimization"
      )
      return requested?.ignored === true
    },
  }
}

export const nativeRuntimePlugin = definePlugin({
  manifest: {
    id: "orahako.runtime.native",
    name: "Native host capabilities",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    entry: "index.js",
    provides: ["native"],
  },
  async apply(ctx) {
    const service = createNativeService()
    if (service.isNative) {
      await loadNativeCapabilities().catch(() => {
        // Capability resolution errors surface when consumers acquire or invoke them.
      })
    }
    ctx.set("native", service)
  },
})

export const widgetRuntimePlugin = definePlugin({
  manifest: {
    id: "orahako.runtime.widgets",
    name: "Native home-screen widgets",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    entry: "index.js",
    inject: ["native"],
    provides: ["widgets"],
  },
  inject: ["native"] as const,
  apply(ctx) {
    ctx.set("widgets", createWidgetService(ctx.native))
  },
})
