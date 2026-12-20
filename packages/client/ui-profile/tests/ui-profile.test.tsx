import { act } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PluginHost } from "@orahako/kernel"
import {
  createMemoryBlobStorage,
  createObservableSource,
  definePlugin,
  PLUGIN_API_VERSION,
  validatePluginManifest,
  type CompositionSource,
  type NativeHostDeviceInfo,
} from "@orahako/sdk"
import { i18nRegistryPlugin } from "@orahako/runtime-i18n"
import { nativeRuntimePlugin } from "@orahako/runtime-native"
import { navigationRuntimePlugin, PluginRouter, routerRuntimePlugin } from "@orahako/runtime-router"
import { createObservableHook, OrahakoApp, slotRegistryPlugin } from "@orahako/runtime-slots"
import { storageRuntimePlugin } from "@orahako/runtime-storage"
import { uiRegistryPlugin } from "@orahako/runtime-ui"
import {
  AvatarMediaController,
  DEBUG_TAP_THRESHOLD,
  manifest,
  PROFILE_PLUGIN_ID,
  profileDictionary,
  profileStore,
  uiProfilePlugin,
} from "../src"
import {
  AcknowledgmentsPage,
  type AcknowledgmentsPageProps,
  type OssNoticesDocument,
} from "../src/pages/acknowledgments-page"
import { DebugPage, type DebugPageProps } from "../src/pages/debug-page"

class MiniNode {
  readonly nodeType: number
  readonly nodeName: string
  readonly tagName?: string
  readonly namespaceURI = "http://www.w3.org/1999/xhtml"
  readonly childNodes: MiniNode[] = []
  parentNode: MiniNode | null = null
  ownerDocument: MiniNode | null = null
  defaultView: unknown = undefined
  nodeValue?: string
  readonly style: Record<string, unknown> = {
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  }
  readonly classList = {
    add: vi.fn(),
    remove: vi.fn(),
    toggle: vi.fn(),
    contains: () => false,
  }
  readonly attributes = new Map<string, string>()
  private readonly listeners = new Map<string, Set<(event: unknown) => void>>()
  private rawText = ""

  constructor(nodeType: number, nodeName: string) {
    this.nodeType = nodeType
    this.nodeName = nodeName
    if (nodeType === 1) this.tagName = nodeName
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null
    const idx = this.parentNode.childNodes.indexOf(this)
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null
  }

  appendChild(child: MiniNode): MiniNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    this.childNodes.push(child)
    return child
  }

  insertBefore(child: MiniNode, before: MiniNode | null): MiniNode {
    if (!before) return this.appendChild(child)
    if (child.parentNode) child.parentNode.removeChild(child)
    const idx = this.childNodes.indexOf(before)
    child.parentNode = this
    if (idx >= 0) this.childNodes.splice(idx, 0, child)
    else this.childNodes.push(child)
    return child
  }

  removeChild(child: MiniNode): MiniNode {
    const idx = this.childNodes.indexOf(child)
    if (idx >= 0) {
      this.childNodes.splice(idx, 1)
      child.parentNode = null
    }
    return child
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value))
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name)
  }

  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} }
  }

  addEventListener(type: string, fn: (event: unknown) => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(fn)
    this.listeners.set(type, set)
  }

  removeEventListener(type: string, fn: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(fn)
  }

  click(): void {
    dispatchBubbleClick(this)
  }

  findByAttr(attrName: string): MiniNode | undefined {
    if (this.attributes.has(attrName)) return this
    for (const child of this.childNodes) {
      const found = child.findByAttr(attrName)
      if (found) return found
    }
    return undefined
  }

  dispatchEventListeners(type: string, event: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event)
    }
  }

  set textContent(val: string) {
    this.childNodes.length = 0
    this.rawText = String(val)
  }

  get textContent(): string {
    if (this.nodeType === 3) return this.nodeValue ?? ""
    if (this.nodeType === 8) return ""
    if (this.childNodes.length === 0) return this.rawText
    return this.childNodes.map((c) => c.textContent).join("")
  }
}

function dispatchBubbleClick(startNode: MiniNode): void {
  const event: Record<string, unknown> = {
    type: "click",
    button: 0,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    target: startNode,
    srcElement: startNode,
    currentTarget: startNode,
    preventDefault() {
      event.defaultPrevented = true
    },
    stopPropagation() {},
  }
  event.nativeEvent = event
  let cursor: MiniNode | null = startNode
  while (cursor) {
    event.currentTarget = cursor
    cursor.dispatchEventListeners("click", event)
    cursor = cursor.parentNode
  }
}

function mountMiniDom() {
  const prevWin = globalThis.window
  const prevDoc = globalThis.document
  const prevAct = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT

  const doc = new MiniNode(9, "#document")
  const docElement = new MiniNode(1, "HTML")
  const body = new MiniNode(1, "BODY")
  doc.appendChild(docElement)
  docElement.appendChild(body)

  const fakeWin = {
    event: undefined,
    HTMLIFrameElement: class {},
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    screen: { width: 1280, height: 800 },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  doc.defaultView = fakeWin

  const docObj = Object.assign(doc, {
    documentElement: docElement,
    body,
    cookie: "",
    activeElement: null,
    createElement(tag: string) {
      const el = new MiniNode(1, tag.toUpperCase())
      el.ownerDocument = docObj
      return el
    },
    createElementNS(_ns: string, tag: string) {
      return docObj.createElement(tag)
    },
    createTextNode(text: string) {
      const node = new MiniNode(3, "#text")
      node.nodeValue = String(text)
      node.ownerDocument = docObj
      return node
    },
    createComment(text: string) {
      const node = new MiniNode(8, "#comment")
      node.nodeValue = String(text)
      node.ownerDocument = docObj
      return node
    },
  })

  docElement.ownerDocument = docObj
  body.ownerDocument = docObj

  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as Record<string, unknown>).window = fakeWin
  ;(globalThis as Record<string, unknown>).document = docObj

  const container = docObj.createElement("div")
  body.appendChild(container)
  const root = createRoot(container as never)

  return {
    container,
    async render(node: React.ReactNode) {
      await act(async () => {
        root.render(node)
      })
    },
    async unmount() {
      await act(async () => {
        root.unmount()
      })
      ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prevAct
      ;(globalThis as Record<string, unknown>).window = prevWin
      ;(globalThis as Record<string, unknown>).document = prevDoc
    },
  }
}

let activeUnmount: (() => Promise<void>) | undefined
afterEach(async () => {
  if (activeUnmount) {
    const fn = activeUnmount
    activeUnmount = undefined
    await fn()
  }
})

function DummyIcon() {
  return null
}

function createProfileTranslator(locale: "en" | "zh" = "en"): AcknowledgmentsPageProps["t"] {
  const translate = (key: string, params?: Record<string, string | number>) => {
    let value: unknown = profileDictionary[locale]
    for (const segment of key.split(".")) {
      value =
        typeof value === "object" && value !== null
          ? (value as Record<string, unknown>)[segment]
          : undefined
    }
    if (typeof value !== "string") throw new Error(`Missing test translation: ${key}`)
    return value.replace(/\{(\w+)\}/g, (match, name: string) =>
      params?.[name] === undefined ? match : String(params[name])
    )
  }
  return translate as AcknowledgmentsPageProps["t"]
}

function acknowledgmentsProps(
  loadNotices: AcknowledgmentsPageProps["loadNotices"]
): AcknowledgmentsPageProps {
  return {
    locale: "en",
    t: createProfileTranslator(),
    loadNotices,
    renderSlotChain: (() => null) as AcknowledgmentsPageProps["renderSlotChain"],
  }
}

function reactProps(node: MiniNode): Record<string, unknown> {
  const key = Object.keys(node).find((candidate) => candidate.startsWith("__reactProps$"))
  if (!key) throw new Error(`React props not found on ${node.nodeName}`)
  return (node as unknown as Record<string, Record<string, unknown>>)[key]!
}

async function changeInput(node: MiniNode, value: string): Promise<void> {
  const onChange = reactProps(node).onChange as
    ((event: { target: { value: string } }) => void) | undefined
  await act(async () => {
    onChange?.({ target: { value } })
  })
}

const noticesFixture: OssNoticesDocument = {
  generatedAt: "2026-01-02T03:04:05.000Z",
  packages: [
    {
      name: "orahako",
      version: "1.2.3",
      license: "GPL-3.0",
      texts: [{ name: "LICENSE", text: "ORAHAKO_FULL_LICENSE_TEXT" }],
    },
    {
      name: "alpha",
      version: "1.0.0",
      license: "MIT",
      author: "Alpha Team",
      url: "https://example.com/alpha",
      texts: [{ name: "LICENSE", text: "ALPHA_FULL_LICENSE_TEXT" }],
    },
    {
      name: "beta",
      version: "2.0.0",
      license: "Apache-2.0",
      texts: [
        { name: "LICENSE", text: "BETA_FULL_LICENSE_TEXT" },
        { name: "NOTICE", text: "BETA_NOTICE_TEXT" },
      ],
    },
  ],
}

function createDebugPageProps(deviceInfo: NativeHostDeviceInfo): DebugPageProps {
  const location = {
    pathname: "/",
    search: "?page=debug",
    href: "/?page=debug",
    params: {},
  }
  const labels = profileDictionary.zh.debug
  return {
    locale: "zh",
    t: ((key: string) => {
      return labels[key.slice("debug.".length) as keyof typeof labels] ?? key
    }) as DebugPageProps["t"],
    renderSlot: () => null,
    useLocation: createObservableHook(createObservableSource(location)),
    useRefreshVersion: createObservableHook(createObservableSource(0)),
    collectDiagnostics: () => ({
      isNative: true,
      platform: "android",
      screen: "1080x2400",
      viewport: "412x915",
      userAgent: "Orahako Test",
      nativeCapabilities: [],
    }),
    getDeviceInfo: async () => deviceInfo,
  }
}

describe("@orahako/ui-profile", () => {
  it("renders native web engine and device diagnostics when available", async () => {
    const dom = mountMiniDom()
    activeUnmount = dom.unmount
    await dom.render(
      <DebugPage
        {...createDebugPageProps({
          manufacturer: "Huawei",
          model: "Mate",
          osVersion: "5.0.0",
          webEngine: "ArkWeb M132 (Evergreen)",
          sdkApiVersion: 20,
          androidSDKVersion: 35,
          deviceType: "phone",
          abiList: "arm64-v8a armeabi-v7a",
        })}
      />
    )

    expect(dom.container.textContent).toContain("Web 引擎")
    expect(dom.container.textContent).toContain("ArkWeb M132 (Evergreen)")
    expect(dom.container.textContent).toContain("系统 API Level")
    expect(dom.container.textContent).toContain("20")
    expect(dom.container.textContent).not.toContain("系统 API Level35")
    expect(dom.container.textContent).toContain("设备类型")
    expect(dom.container.textContent).toContain("phone")
    expect(dom.container.textContent).toContain("ABI 架构")
    expect(dom.container.textContent).toContain("arm64-v8a armeabi-v7a")

    activeUnmount = undefined
    await dom.unmount()
  })

  it("uses the legacy Android SDK field and hides unavailable diagnostics", async () => {
    const dom = mountMiniDom()
    activeUnmount = dom.unmount
    await dom.render(<DebugPage {...createDebugPageProps({ androidSDKVersion: 35 })} />)

    expect(dom.container.textContent).toContain("系统 API Level")
    expect(dom.container.textContent).toContain("35")
    expect(dom.container.textContent).not.toContain("Web 引擎")
    expect(dom.container.textContent).not.toContain("设备类型")
    expect(dom.container.textContent).not.toContain("ABI 架构")

    activeUnmount = undefined
    await dom.unmount()
  })
  it("validates API v1 manifest, avatar media controller, and profile store", async () => {
    const validated = validatePluginManifest(manifest)
    expect(validated.id).toBe(PROFILE_PLUGIN_ID)
    expect(validated.kind).toBe("feature")
    expect(validated.providerIndependent).toBe(true)
    expect(validated.required).toBe(true)
    expect(validated.blobQuotaMB).toBe(16)
    expect(validated.provides).toEqual(["profile"])
    expect(validated.inject).toEqual([
      "ui",
      "slots",
      "router",
      "navigation",
      "i18n",
      "storage",
      "native",
    ])

    const store = profileStore.create()
    store.actions.setDisplayName("  Alice  ")
    expect(store.source.getSnapshot().displayName).toBe("Alice")
    store.dispose()

    const media = new AvatarMediaController({ blobs: createMemoryBlobStorage() })
    const sampleDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    const token = await media.saveDataUrl(sampleDataUrl)
    expect(token).toBeTruthy()
    expect(media.urlSource.getSnapshot()).toBeTruthy()

    await media.remove()
    expect(media.urlSource.getSnapshot()).toBeNull()
    media.dispose()
  })

  it("registers me/avatar/about/acknowledgments/debug pages, slots, sidebar footer, and navigates to debug on 7-tap version trigger", async () => {
    const dom = mountMiniDom()
    activeUnmount = dom.unmount

    const testShell = definePlugin({
      manifest: {
        id: "test.shell",
        name: "Test Shell",
        version: "1.0.0",
        apiVersion: PLUGIN_API_VERSION,
        kind: "shell",
        entry: "index.js",
      },
      inject: ["ui"],
      apply(ctx) {
        ctx.ui.registerShell(
          {
            id: "default",
            name: "Shell",
            children: {
              "shell.sidebar.footer": { kind: "list" },
            },
          },
          (props) => (
            <div>
              <aside>{props.renderSlot("shell.sidebar.footer")}</aside>
              <main>{props.children}</main>
            </div>
          )
        )
      },
    })

    const extraPlugin = definePlugin({
      manifest: {
        id: "example.profile-ext",
        name: "Profile Ext",
        version: "1.0.0",
        apiVersion: PLUGIN_API_VERSION,
        kind: "feature",
        entry: "index.js",
      },
      inject: ["ui", "slots"],
      apply(ctx) {
        ctx.ui.registerPage({ id: "tool", requiresProvider: false }, () => <div>Tool</div>)
        ctx.ui.registerPage({ id: "plugins", route: "plugins", requiresProvider: false }, () => (
          <div>Extensions</div>
        ))
        ctx.ui.registerNavigation({
          id: "tool",
          title: "Campus Tool",
          page: "tool",
          icon: DummyIcon,
          group: "extras",
        })
        ctx.ui.registerNavigationGroup({
          id: "toybox",
          title: "玩具箱",
          order: 35,
          layout: "grid",
        })
        ctx.ui.registerNavigation({
          id: "toy-item",
          title: "Mini Toy",
          page: "tool",
          icon: DummyIcon,
          group: "toybox",
        })
        ctx.slots.inject("profile.accountActions", () =>
          ctx.slots.register({ id: "logout-btn", slot: "profile.accountActions" }, () => (
            <div>CUSTOM_ACCOUNT_ACTION</div>
          ))
        )
        ctx.slots.inject("about.extra", () =>
          ctx.slots.register({ id: "ota-row", slot: "about.extra" }, () => (
            <div>ABOUT_EXTRA_ROW</div>
          ))
        )
        ctx.slots.inject("debug.panels", () =>
          ctx.slots.register({ id: "custom-diag", slot: "debug.panels" }, () => (
            <div>CUSTOM_DEBUG_PANEL</div>
          ))
        )
      },
    })

    const source: CompositionSource = {
      appVersion: "0.16.0",
      appBuild: "b42",
      composition: {
        id: "test.profile",
        version: 1,
        defaults: { shell: "test.shell:default" },
        plugins: [
          { id: "orahako.runtime.storage", protected: true },
          { id: "orahako.runtime.slots", protected: true },
          { id: "orahako.runtime.ui", protected: true },
          { id: "orahako.runtime.i18n", protected: true },
          { id: "orahako.runtime.router", protected: true, config: { initialHref: "/" } },
          { id: "orahako.runtime.navigation", protected: true },
          { id: "orahako.runtime.native", protected: true },
          { id: "test.shell", protected: true },
          {
            id: PROFILE_PLUGIN_ID,
            protected: true,
            config: { appVersion: "0.16.0", appBuild: "b42" },
          },
          { id: "example.profile-ext" },
        ],
      },
      plugins: [
        storageRuntimePlugin,
        slotRegistryPlugin,
        uiRegistryPlugin,
        i18nRegistryPlugin,
        routerRuntimePlugin,
        navigationRuntimePlugin,
        nativeRuntimePlugin,
        testShell,
        uiProfilePlugin,
        extraPlugin,
      ],
    }

    const host = new PluginHost(source, { platformModules: {} })
    await host.bootstrap()
    const router = host.runtime.context.get("router") as PluginRouter

    expect(host.i18n?.translate(PROFILE_PLUGIN_ID, "nav.me", "en")).toBe("Me")
    expect(host.i18n?.translate(PROFILE_PLUGIN_ID, "nav.me", "zh")).toBe("我的")

    // 1. Root `/` resolves primary page `me` (since me has primary: true) + sidebar footer!
    await dom.render(<OrahakoApp host={host} />)
    expect(router.current.getSnapshot().href).toBe("/?plugin=orahako.profile&page=me")
    expect(dom.container.textContent).toContain("个人资料")
    expect(dom.container.textContent).toContain("偏好设置")
    expect(dom.container.textContent).toContain("Campus Tool")
    expect(dom.container.textContent).toContain("玩具箱")
    expect(dom.container.textContent).toContain("Mini Toy")
    expect(dom.container.textContent).toContain("CUSTOM_ACCOUNT_ACTION")
    expect(dom.container.textContent).toContain("v0.16.0 (b42)")

    // Collapsing and expanding a group toggles its items cleanly
    const findNodeByAttrValue = (
      root: MiniNode,
      attr: string,
      value: string
    ): MiniNode | undefined => {
      if (root.attributes.get(attr) === value) return root
      for (const child of root.childNodes) {
        const found = findNodeByAttrValue(child, attr, value)
        if (found) return found
      }
      return undefined
    }
    const toySection = findNodeByAttrValue(dom.container, "data-me-group", "toybox")
    expect(findNodeByAttrValue(dom.container, "data-me-nav-item", "plugins")).toBeUndefined()
    expect(findNodeByAttrValue(dom.container, "data-me-nav-item", "settings")).toBeDefined()
    expect(toySection?.attributes.get("data-me-group-layout")).toBe("grid")
    const toyToggle = toySection?.findByAttr("data-me-group-toggle")
    expect(toyToggle).toBeDefined()
    await act(async () => {
      toyToggle!.click()
    })
    expect(dom.container.textContent).not.toContain("Mini Toy")
    await act(async () => {
      findNodeByAttrValue(dom.container, "data-me-group", "toybox")!
        .findByAttr("data-me-group-toggle")!
        .click()
    })
    expect(dom.container.textContent).toContain("Mini Toy")

    // Right-clicking / long-pressing a nav item pins it to the top shortcut bar and unpins on repeat
    expect(dom.container.findByAttr("data-me-pinned-bar")).toBeUndefined()
    const toolAnchor = findNodeByAttrValue(
      dom.container,
      "data-me-nav-item",
      "example.profile-ext:tool"
    )
    expect(toolAnchor).toBeDefined()
    const onContextMenu = reactProps(toolAnchor!).onContextMenu as
      ((event: { preventDefault: () => void }) => void) | undefined
    await act(async () => {
      onContextMenu?.({ preventDefault: () => {} })
    })
    expect(dom.container.findByAttr("data-me-pinned-bar")).toBeDefined()
    expect(dom.container.findByAttr("data-me-pinned-chip")).toBeDefined()
    const pinnedChip = dom.container.findByAttr("data-me-pinned-chip")!
    const chipContextMenu = reactProps(pinnedChip).onContextMenu as
      ((event: { preventDefault: () => void }) => void) | undefined
    await act(async () => {
      chipContextMenu?.({ preventDefault: () => {} })
    })
    expect(dom.container.findByAttr("data-me-pinned-bar")).toBeUndefined()

    // 2. Render Avatar page cleanly
    await act(async () => {
      router.push({ route: "avatar" })
    })
    expect(router.current.getSnapshot().href).toBe("/?plugin=orahako.profile&page=avatar")
    expect(dom.container.textContent).toContain("自定义头像")

    // 3. Navigate to About page -> renders about.extra & 7-tap version button navigates to Debug!
    await act(async () => {
      router.push({ route: "about" })
    })
    expect(router.current.getSnapshot().href).toBe("/?plugin=orahako.profile&page=about")
    expect(dom.container.textContent).toContain("ABOUT_EXTRA_ROW")
    expect(dom.container.textContent).toContain("Thatht137/ysu-client")

    const acknowledgmentsEntry = dom.container.findByAttr("data-about-acknowledgments")
    expect(acknowledgmentsEntry).toBeDefined()
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
    } as Response)
    await act(async () => {
      acknowledgmentsEntry!.click()
    })
    expect(router.current.getSnapshot().href).toBe("/?plugin=orahako.profile&page=acknowledgments")
    expect(dom.container.findByAttr("data-oss-missing")).toBeDefined()
    expect(dom.container.textContent).toContain("尚未生成开源许可信息")
    fetchSpy.mockRestore()

    await act(async () => {
      router.push({ route: "about" })
    })

    const versionBtn = dom.container.findByAttr("data-about-version-trigger")
    expect(versionBtn).toBeDefined()

    for (let i = 0; i < DEBUG_TAP_THRESHOLD; i += 1) {
      await act(async () => {
        versionBtn!.click()
      })
    }

    // 4. Automatically navigated to Debug page & rendered debug.panels!
    expect(router.current.getSnapshot().href).toBe("/?plugin=orahako.profile&page=debug")
    expect(dom.container.textContent).toContain("平台与运行时")
    expect(dom.container.textContent).toContain("CUSTOM_DEBUG_PANEL")

    // Static markup check in English
    await act(async () => {
      host.i18n?.setLocale("en")
    })
    const debugEnMarkup = renderToStaticMarkup(<OrahakoApp host={host} />)
    expect(debugEnMarkup).toContain("Platform &amp; Runtime")

    activeUnmount = undefined
    await dom.unmount()
    host.dispose()
  })

  it("renders notices, filters by package or license, and expands complete license texts", async () => {
    const dom = mountMiniDom()
    activeUnmount = dom.unmount
    const loadNotices = vi.fn().mockResolvedValue(noticesFixture)

    await dom.render(<AcknowledgmentsPage {...acknowledgmentsProps(loadNotices)} />)

    expect(loadNotices).toHaveBeenCalledTimes(1)
    expect(dom.container.textContent).toContain("3 open source projects")
    expect(dom.container.textContent).toContain("alpha")
    expect(dom.container.textContent).toContain("beta")

    const firstPackage = dom.container.findByAttr("data-oss-package")
    expect(firstPackage).toBeDefined()
    await act(async () => {
      firstPackage!.click()
    })
    expect(dom.container.textContent).toContain("ORAHAKO_FULL_LICENSE_TEXT")

    const search = dom.container.findByAttr("data-oss-search")
    expect(search).toBeDefined()
    await changeInput(search!, "alpha")
    expect(dom.container.textContent).toContain("alpha")
    expect(dom.container.textContent).not.toContain("beta")
    expect(dom.container.textContent).toContain("Showing 1 of 3 open source projects")

    await changeInput(search!, "apache")
    expect(dom.container.textContent).toContain("beta")
    expect(dom.container.textContent).not.toContain("alpha")
    const betaPackage = dom.container.findByAttr("data-oss-package")
    await act(async () => {
      betaPackage!.click()
    })
    expect(dom.container.textContent).toContain("BETA_FULL_LICENSE_TEXT")
    expect(dom.container.textContent).toContain("BETA_NOTICE_TEXT")

    await changeInput(search!, "does-not-exist")
    expect(dom.container.findByAttr("data-oss-empty-search")).toBeDefined()
    expect(dom.container.textContent).toContain("No matching projects")
  })

  it("shows a friendly state when notices have not been generated", async () => {
    const dom = mountMiniDom()
    activeUnmount = dom.unmount

    await dom.render(
      <AcknowledgmentsPage {...acknowledgmentsProps(vi.fn().mockResolvedValue(null))} />
    )

    expect(dom.container.findByAttr("data-oss-missing")).toBeDefined()
    expect(dom.container.textContent).toContain("Open source notices have not been generated")
    expect(dom.container.textContent).toContain("pnpm run generate:oss-notices")
  })

  it("shows load failure and empty-data states", async () => {
    const failingDom = mountMiniDom()
    activeUnmount = failingDom.unmount
    await failingDom.render(
      <AcknowledgmentsPage
        {...acknowledgmentsProps(vi.fn().mockRejectedValue(new Error("broken JSON")))}
      />
    )
    expect(failingDom.container.findByAttr("data-oss-error")).toBeDefined()
    expect(failingDom.container.textContent).toContain("Unable to read open source notices")
    await failingDom.unmount()
    activeUnmount = undefined

    const emptyDom = mountMiniDom()
    activeUnmount = emptyDom.unmount
    await emptyDom.render(
      <AcknowledgmentsPage
        {...acknowledgmentsProps(
          vi.fn().mockResolvedValue({ generatedAt: noticesFixture.generatedAt, packages: [] })
        )}
      />
    )
    expect(emptyDom.container.findByAttr("data-oss-empty")).toBeDefined()
    expect(emptyDom.container.textContent).toContain("No open source projects")
  })
})
