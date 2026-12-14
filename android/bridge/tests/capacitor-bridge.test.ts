import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NATIVE_HOST_BRIDGE_GLOBAL_KEY } from "@orahako/sdk"
import { createCapacitorHostBridge } from "../src/index"

const mocks = vi.hoisted(() => ({
  getSupportedAbis: vi.fn(),
  describe: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
  invoke: vi.fn(),
  addNativeListener: vi.fn(),
  httpRequest: vi.fn(),
  clearCookies: vi.fn(),
  appGetInfo: vi.fn(),
  appGetLaunchUrl: vi.fn(),
  appAddListener: vi.fn(),
  appExit: vi.fn(),
  deviceGetInfo: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  getUri: vi.fn(),
  convertFileSrc: vi.fn(),
}))

const nativePlugin = {
  getSupportedAbis: mocks.getSupportedAbis,
  describe: mocks.describe,
  acquire: mocks.acquire,
  release: mocks.release,
  invoke: mocks.invoke,
  addListener: mocks.addNativeListener,
}

const appPlugin = {
  getInfo: mocks.appGetInfo,
  getLaunchUrl: mocks.appGetLaunchUrl,
  addListener: mocks.appAddListener,
  exitApp: mocks.appExit,
}

const devicePlugin = { getInfo: mocks.deviceGetInfo }
const filesystemPlugin = {
  writeFile: mocks.writeFile,
  deleteFile: mocks.deleteFile,
  getUri: mocks.getUri,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.addNativeListener.mockResolvedValue({ remove: async () => {} })
  mocks.appAddListener.mockResolvedValue({ remove: async () => {} })
  mocks.clearCookies.mockResolvedValue(undefined)
  mocks.convertFileSrc.mockImplementation(
    (uri: string) => `capacitor://localhost/_capacitor_file_${uri}`
  )
  Reflect.set(globalThis, "Capacitor", {
    convertFileSrc: mocks.convertFileSrc,
    Plugins: {
      OrahakoNative: nativePlugin,
      App: appPlugin,
      Device: devicePlugin,
      Filesystem: filesystemPlugin,
      CapacitorHttp: { request: mocks.httpRequest },
      CapacitorCookies: { clearAllCookies: mocks.clearCookies },
    },
  })
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, "Capacitor")
  Reflect.deleteProperty(globalThis, NATIVE_HOST_BRIDGE_GLOBAL_KEY)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("Capacitor host bridge installation", () => {
  it("installs a static Android host without eagerly reading window.Capacitor", async () => {
    let capacitorReads = 0
    Object.defineProperty(globalThis, "Capacitor", {
      configurable: true,
      get() {
        capacitorReads += 1
        throw new Error("Capacitor was read before document initialization")
      },
    })

    vi.resetModules()
    // Exercise the actual document-start module loading boundary after installing the getter.
    const lazyAdapter = await import("../src/index")
    const bridge = lazyAdapter.createCapacitorHostBridge()
    expect(bridge).toMatchObject({ platform: "android", isNative: true, platformLabel: "Android" })
    expect(capacitorReads).toBe(0)

    await import("../src/entry")
    expect(Reflect.get(globalThis, NATIVE_HOST_BRIDGE_GLOBAL_KEY)).toMatchObject({
      platform: "android",
      isNative: true,
    })
    expect(capacitorReads).toBe(0)
  })
})

describe("capabilities", () => {
  it("reports a missing native plugin clearly", () => {
    Reflect.get(globalThis, "Capacitor").Plugins.OrahakoNative = undefined
    const bridge = createCapacitorHostBridge()
    expect(() => bridge.capabilities.describe()).toThrow(
      "Capacitor plugin OrahakoNative is not available"
    )
  })

  it("delegates every companion operation and maps capability events", async () => {
    const bridge = createCapacitorHostBridge()
    const listener = vi.fn()
    const lease = { token: "lease", id: "native.files", version: 1, dependencies: [] }
    mocks.getSupportedAbis.mockResolvedValue({ supportedAbis: ["arm64-v8a"] })
    mocks.describe.mockResolvedValue({ capabilities: [{ id: "native.files", version: 1 }] })
    mocks.acquire.mockResolvedValue(lease)
    mocks.release.mockResolvedValue({ released: true })
    mocks.invoke.mockResolvedValue({ saved: true })

    await expect(bridge.capabilities.getSupportedAbis()).resolves.toEqual({
      supportedAbis: ["arm64-v8a"],
    })
    await expect(bridge.capabilities.describe()).resolves.toEqual({
      capabilities: [{ id: "native.files", version: 1 }],
    })
    await expect(bridge.capabilities.acquire({ id: "native.files@1" })).resolves.toEqual(lease)
    await expect(bridge.capabilities.release({ token: "lease" })).resolves.toEqual({
      released: true,
    })
    await expect(
      bridge.capabilities.invoke({ id: "native.files@1", method: "save", payload: { path: "a" } })
    ).resolves.toEqual({ saved: true })
    await bridge.capabilities.addEventListener(listener)

    expect(mocks.acquire).toHaveBeenCalledWith({ id: "native.files@1" })
    expect(mocks.release).toHaveBeenCalledWith({ token: "lease" })
    expect(mocks.invoke).toHaveBeenCalledWith({
      id: "native.files@1",
      method: "save",
      payload: { path: "a" },
    })
    expect(mocks.addNativeListener).toHaveBeenCalledWith("capabilityEvent", listener)
  })
})

describe("HTTP", () => {
  it("serializes FormData, preserves binary response data, and lowercases response headers", async () => {
    const bridge = createCapacitorHostBridge()
    const form = new FormData()
    form.append("key", "photos/test.png")
    form.append(
      "file",
      new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }),
      "test.png"
    )
    mocks.httpRequest.mockResolvedValueOnce({
      status: 201,
      url: "https://example.edu/upload",
      headers: { "X-Upload": "ok", "X-Multi": ["a", "b"] },
      data: "/9j/",
    })

    const response = await bridge.http!.request({
      method: "POST",
      url: "https://example.edu/upload",
      headers: { "Content-Type": "ignored", "X-Request": "yes" },
      body: form,
      responseType: "arraybuffer",
      followRedirects: false,
      connectTimeout: 1234,
      readTimeout: 5678,
    })

    expect(mocks.httpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        url: "https://example.edu/upload",
        dataType: "formData",
        data: [
          { type: "string", key: "key", value: "photos/test.png" },
          {
            type: "base64File",
            key: "file",
            value: "iVBORw==",
            fileName: "test.png",
            contentType: "image/png",
          },
        ],
        headers: expect.objectContaining({
          "Content-Type": "multipart/form-data",
          "X-Request": "yes",
        }),
        responseType: "arraybuffer",
        disableRedirects: true,
        connectTimeout: 1234,
        readTimeout: 5678,
      })
    )
    expect(response).toEqual({
      status: 201,
      url: "https://example.edu/upload",
      headers: { "x-upload": "ok", "x-multi": "a, b" },
      data: "/9j/",
    })
  })

  describe("without Promise.withResolvers", () => {
    const originalWithResolvers = Object.getOwnPropertyDescriptor(Promise, "withResolvers")

    beforeEach(() => {
      Object.defineProperty(Promise, "withResolvers", {
        configurable: true,
        writable: true,
        value: undefined,
      })
    })

    afterEach(() => {
      if (originalWithResolvers) {
        Object.defineProperty(Promise, "withResolvers", originalWithResolvers)
      } else {
        Reflect.deleteProperty(Promise, "withResolvers")
      }
    })

    it("resolves a request with an AbortSignal", async () => {
      const bridge = createCapacitorHostBridge()
      const controller = new AbortController()
      mocks.httpRequest.mockResolvedValueOnce({
        status: 200,
        url: "https://example.edu/items/9",
        headers: {},
        data: "ok",
      })

      await expect(
        bridge.http!.request({
          method: "GET",
          url: "https://example.edu/items/9",
          headers: {},
          signal: controller.signal,
        })
      ).resolves.toMatchObject({ status: 200, data: "ok" })
    })

    it("rejects an in-flight request on abort and observes late native rejection", async () => {
      const bridge = createCapacitorHostBridge()
      let rejectNative: (reason?: unknown) => void = () => {}
      const native = new Promise<never>((_resolve, reject) => {
        rejectNative = reject
      })
      mocks.httpRequest.mockReturnValue(native)
      const controller = new AbortController()

      const pending = bridge.http!.request({
        method: "DELETE",
        url: "https://example.edu/items/9",
        headers: {},
        signal: controller.signal,
      })
      controller.abort()

      await expect(pending).rejects.toMatchObject({ name: "AbortError" })
      rejectNative(new Error("late native failure"))
      await Promise.resolve()
    })
  })

  it("does not invoke native HTTP when abortion happens during FormData serialization", async () => {
    const bridge = createCapacitorHostBridge()
    const controller = new AbortController()
    const file = new File(["demo"], "demo.txt", { type: "text/plain" })
    const originalArrayBuffer = file.arrayBuffer.bind(file)
    file.arrayBuffer = async () => {
      controller.abort()
      return originalArrayBuffer()
    }
    const form = new FormData()
    form.entries = function* (): FormDataIterator<[string, FormDataEntryValue]> {
      yield ["file", file]
      return undefined
    }

    await expect(
      bridge.http!.request({
        method: "PUT",
        url: "https://example.edu/upload",
        headers: {},
        body: form,
        signal: controller.signal,
      })
    ).rejects.toMatchObject({ name: "AbortError" })
    expect(mocks.httpRequest).not.toHaveBeenCalled()
  })

  it("clears all native WebView cookies when the cookies plugin is present", async () => {
    await createCapacitorHostBridge().http!.clearNativeCookies!()
    expect(mocks.clearCookies).toHaveBeenCalledOnce()
  })
})

describe("app, device, and media filesystem", () => {
  it("delegates app operations without assimilating Capacitor's thenable plugin proxy", async () => {
    const proxyApp = new Proxy(appPlugin, {
      get(target, property) {
        if (property === "then") return () => {}
        return Reflect.get(target, property)
      },
    })
    Reflect.get(globalThis, "Capacitor").Plugins.App = proxyApp
    mocks.appGetInfo.mockResolvedValue({
      name: "Orahako",
      id: "me.uwen.orahako",
      version: "1.0.0",
      build: "100",
    })
    mocks.appGetLaunchUrl.mockResolvedValue({ url: "orahako://exams" })
    mocks.appExit.mockResolvedValue(undefined)

    const app = createCapacitorHostBridge().app!
    await expect(app.getInfo()).resolves.toMatchObject({ id: "me.uwen.orahako" })
    await expect(app.getLaunchUrl()).resolves.toEqual({ url: "orahako://exams" })
    const urlListener = vi.fn()
    const backListener = vi.fn()
    const stateListener = vi.fn()
    await app.onUrlOpen(urlListener)
    await app.onBackButton(backListener)
    await app.onStateChange(stateListener)
    await app.exitApp()

    expect(mocks.appAddListener.mock.calls).toEqual([
      ["appUrlOpen", urlListener],
      ["backButton", backListener],
      ["appStateChange", stateListener],
    ])
    expect(mocks.appExit).toHaveBeenCalledOnce()
  })

  it("normalizes synchronous Capacitor Android addListener handles into real Promises", async () => {
    const syncRemove = vi.fn(async () => {})
    mocks.addNativeListener.mockReturnValue({ remove: syncRemove })
    mocks.appAddListener.mockReturnValue({ remove: syncRemove })

    const bridge = createCapacitorHostBridge()
    const capHandlePromise = bridge.capabilities.addEventListener(vi.fn())
    const urlHandlePromise = bridge.app!.onUrlOpen(vi.fn())
    const backHandlePromise = bridge.app!.onBackButton(vi.fn())
    const stateHandlePromise = bridge.app!.onStateChange(vi.fn())

    expect(capHandlePromise).toBeInstanceOf(Promise)
    expect(urlHandlePromise).toBeInstanceOf(Promise)
    expect(backHandlePromise).toBeInstanceOf(Promise)
    expect(stateHandlePromise).toBeInstanceOf(Promise)

    const [capHandle, urlHandle, backHandle, stateHandle] = await Promise.all([
      capHandlePromise,
      urlHandlePromise,
      backHandlePromise,
      stateHandlePromise,
    ])
    await capHandle.remove()
    await urlHandle.remove()
    await backHandle.remove()
    await stateHandle.remove()
    expect(syncRemove).toHaveBeenCalledTimes(4)
  })

  it("adds SDK API and WebView engine diagnostics to device information", async () => {
    const info = {
      operatingSystem: "android",
      osVersion: "16",
      manufacturer: "Google",
      model: "Pixel",
      webViewVersion: "140.0.0.0",
      androidSDKVersion: 36,
    }
    mocks.deviceGetInfo.mockResolvedValue(info)
    await expect(createCapacitorHostBridge().device!.getInfo()).resolves.toEqual({
      ...info,
      sdkApiVersion: 36,
      webEngine: "WebView 140.0.0.0",
    })
  })

  it("falls back to the user agent for the WebView engine version", async () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132.0.6834.163 Mobile Safari/537.36",
    })
    mocks.deviceGetInfo.mockResolvedValue({
      operatingSystem: "android",
      webViewVersion: "",
      androidSDKVersion: 35,
    })

    await expect(createCapacitorHostBridge().device!.getInfo()).resolves.toMatchObject({
      sdkApiVersion: 35,
      webEngine: "WebView 132.0.6834.163",
    })
  })

  it("uses the app data directory and converts media URIs with cache busting", async () => {
    const mediaFs = createCapacitorHostBridge().mediaFs!
    mocks.writeFile.mockResolvedValue({ uri: "file:///data/media.png" })
    mocks.deleteFile.mockResolvedValue(undefined)
    mocks.getUri.mockResolvedValue({ uri: "file:///data/media.png" })
    vi.spyOn(Date, "now").mockReturnValue(123456)

    await mediaFs.writeBase64("media.png", "aGVsbG8=")
    await mediaFs.deleteFile("media.png")
    await expect(mediaFs.getFileUrl("media.png")).resolves.toBe(
      "capacitor://localhost/_capacitor_file_file:///data/media.png?t=123456"
    )

    expect(mocks.writeFile).toHaveBeenCalledWith({
      path: "media.png",
      data: "aGVsbG8=",
      directory: "DATA",
      recursive: true,
    })
    expect(mocks.deleteFile).toHaveBeenCalledWith({ path: "media.png", directory: "DATA" })
    expect(mocks.getUri).toHaveBeenCalledWith({ path: "media.png", directory: "DATA" })
  })
})
