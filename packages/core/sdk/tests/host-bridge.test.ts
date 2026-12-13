import { afterEach, describe, expect, it, vi } from "vitest"
import {
  getHostPlatform,
  getNativeHostBridge,
  isNativeHost,
  loadNativeCapabilities,
  NATIVE_HOST_BRIDGE_GLOBAL_KEY,
  nativeCapabilities,
  registerNativeHostBridge,
  WEB_HOST_BRIDGE,
  type NativeHostBridge,
} from "../src"

function createBridge(describe: NativeHostBridge["capabilities"]["describe"]): NativeHostBridge {
  return {
    platform: "android",
    isNative: true,
    capabilities: {
      getSupportedAbis: async () => ({ supportedAbis: [] }),
      describe,
      acquire: async () => {
        throw new Error("not used")
      },
      release: async () => ({ released: false }),
      invoke: async () => {
        throw new Error("not used")
      },
      addEventListener: async () => ({ remove: async () => {} }),
    },
  }
}

afterEach(() => {
  registerNativeHostBridge(null)
  Reflect.deleteProperty(globalThis, NATIVE_HOST_BRIDGE_GLOBAL_KEY)
})

describe("native host bridge registry", () => {
  it("falls back to the Web host and reads a document-start global installation", () => {
    expect(getNativeHostBridge()).toBe(WEB_HOST_BRIDGE)
    expect(isNativeHost()).toBe(false)
    expect(getHostPlatform()).toBe("web")

    const installed = createBridge(async () => ({ capabilities: [] }))
    Reflect.set(globalThis, NATIVE_HOST_BRIDGE_GLOBAL_KEY, installed)
    expect(getNativeHostBridge()).toBe(installed)
    expect(isNativeHost()).toBe(true)
    expect(getHostPlatform()).toBe("android")

    registerNativeHostBridge(WEB_HOST_BRIDGE)
    expect(getNativeHostBridge()).toBe(WEB_HOST_BRIDGE)
  })

  it("clears cached descriptors and stale in-flight work when the bridge changes", async () => {
    const firstDescribe = vi.fn(async () => ({
      capabilities: [{ id: "native.files", version: 1, methods: [] }],
    }))
    const secondDescribe = vi.fn(async () => ({
      capabilities: [{ id: "native.motion", version: 1, methods: [] }],
    }))
    registerNativeHostBridge(createBridge(firstDescribe))
    await loadNativeCapabilities()
    expect(nativeCapabilities.has("native.files@1")).toBe(true)

    registerNativeHostBridge(createBridge(secondDescribe))
    expect(nativeCapabilities.list()).toEqual([])
    await loadNativeCapabilities()
    expect(nativeCapabilities.has("native.files@1")).toBe(false)
    expect(nativeCapabilities.has("native.motion@1")).toBe(true)
    expect(secondDescribe).toHaveBeenCalledOnce()

    const stale = Promise.withResolvers<{
      capabilities: [{ id: string; version: number; methods: string[] }]
    }>()
    registerNativeHostBridge(createBridge(() => stale.promise))
    void loadNativeCapabilities()
    registerNativeHostBridge(createBridge(secondDescribe))
    await loadNativeCapabilities()
    stale.resolve({ capabilities: [{ id: "native.stale", version: 1, methods: [] }] })
    await stale.promise
    await Promise.resolve()
    expect(nativeCapabilities.has("native.stale@1")).toBe(false)
    expect(nativeCapabilities.has("native.motion@1")).toBe(true)
  })
})
