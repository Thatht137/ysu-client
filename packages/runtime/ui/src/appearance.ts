import {
  createObservableSource,
  definePlugin,
  PLUGIN_API_VERSION,
  type AppearanceColorMode,
  type AppearanceResolvedColorMode,
  type AppearanceSnapshot,
  type ObservableSource,
  type PluginAppearanceService,
  type PluginNativeService,
  type PluginStorageService,
  type PullRefreshIndicatorConfig,
} from "@orahako/sdk"

export const APPEARANCE_RUNTIME_PLUGIN_ID = "orahako.runtime.appearance"

const STORAGE_KEY = "color-mode"
const NATIVE_WEBVIEW_CAPABILITY = "native.webview@1"
const LIGHT_THEME_COLOR = "#f4f4f6"
const DARK_THEME_COLOR = "#1c1c1e"

function toHexChannel(channel: number): string {
  return Math.max(0, Math.min(255, Math.round(channel)))
    .toString(16)
    .padStart(2, "0")
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`
}

function resolveCssColorToHex(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase()
  }
  const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(trimmed)
  if (shortHex) {
    return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`.toLowerCase()
  }
  const rgbMatch =
    /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.%]+)?\s*\)$/i.exec(trimmed)
  if (rgbMatch) {
    return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]))
  }
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null
  }
  try {
    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = "rgba(0, 0, 0, 0)"
    ctx.fillStyle = trimmed
    ctx.fillRect(0, 0, 1, 1)
    const data = ctx.getImageData(0, 0, 1, 1).data
    if (!data || data[3] === 0) return null
    return rgbToHex(data[0]!, data[1]!, data[2]!)
  } catch {
    return null
  }
}

function resolveDocumentThemeColor(isDark: boolean): string {
  const fallback = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
  if (
    typeof document === "undefined" ||
    !document.documentElement ||
    typeof getComputedStyle !== "function"
  ) {
    return fallback
  }
  try {
    const background = getComputedStyle(document.documentElement)
      .getPropertyValue("--background")
      .trim()
    return resolveCssColorToHex(background) ?? fallback
  } catch {
    return fallback
  }
}

function syncThemeColorMeta(color: string): void {
  if (typeof document === "undefined") return
  const metas =
    typeof document.querySelectorAll === "function"
      ? Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
      : typeof document.querySelector === "function"
        ? ([document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')].filter(
            Boolean
          ) as HTMLMetaElement[])
        : []
  if (!metas.length) {
    if (!document.head || typeof document.createElement !== "function") return
    const target = document.createElement("meta")
    target.setAttribute("name", "theme-color")
    target.setAttribute("content", color)
    document.head.appendChild(target)
    return
  }
  // The host may reconcile these nodes on navigation. Keep each media variant mounted.
  for (const meta of metas) {
    if (meta.getAttribute("content") !== color) meta.setAttribute("content", color)
  }
}

function isColorMode(value: unknown): value is AppearanceColorMode {
  return value === "light" || value === "dark" || value === "system"
}

function detectSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
}

const DEFAULT_PULL_REFRESH_INDICATOR: PullRefreshIndicatorConfig = { mode: "default" }

function resolveSnapshot(
  colorMode: AppearanceColorMode,
  systemDark: boolean,
  pullRefreshIndicator: PullRefreshIndicatorConfig,
  forcedColorMode: AppearanceResolvedColorMode | null
): AppearanceSnapshot {
  const resolvedColorMode: AppearanceResolvedColorMode =
    forcedColorMode ??
    (colorMode === "dark" || (colorMode === "system" && systemDark) ? "dark" : "light")
  const isDark = resolvedColorMode === "dark"
  return {
    colorMode,
    resolvedColorMode,
    isDark,
    ...(forcedColorMode ? { forcedColorMode } : {}),
    pullRefreshIndicator,
  }
}

function syncDocumentDarkClass(isDark: boolean, native?: PluginNativeService): void {
  if (typeof document !== "undefined" && document.documentElement?.classList) {
    document.documentElement.classList.toggle("dark", isDark)
    syncThemeColorMeta(resolveDocumentThemeColor(isDark))
  }
  if (native?.isNative && native.capabilities.has(NATIVE_WEBVIEW_CAPABILITY)) {
    void native.capabilities
      .invoke(NATIVE_WEBVIEW_CAPABILITY, "setSystemBarAppearance", { isDark })
      .catch(() => {})
  }
}

export class AppearanceRegistry implements PluginAppearanceService {
  readonly state: ObservableSource<AppearanceSnapshot>
  private readonly stateSource: ReturnType<typeof createObservableSource<AppearanceSnapshot>>
  private colorMode: AppearanceColorMode
  private mutatedBeforeHydration = false
  private systemDark: boolean
  private forcedColorMode: AppearanceResolvedColorMode | null = null
  private pullRefreshIndicator: PullRefreshIndicatorConfig = DEFAULT_PULL_REFRESH_INDICATOR
  private disposed = false
  private detachMedia: (() => void) | null = null

  constructor(
    private readonly storage?: PluginStorageService,
    initialColorMode: AppearanceColorMode = "system",
    private readonly native?: PluginNativeService
  ) {
    this.colorMode = initialColorMode
    this.systemDark = detectSystemPrefersDark()
    const initial = resolveSnapshot(
      this.colorMode,
      this.systemDark,
      this.pullRefreshIndicator,
      this.forcedColorMode
    )
    this.stateSource = createObservableSource<AppearanceSnapshot>(initial)
    this.state = {
      getSnapshot: this.stateSource.getSnapshot,
      subscribe: this.stateSource.subscribe,
    }
    syncDocumentDarkClass(initial.isDark, this.native)
    this.attachMediaListener()
    void this.hydrate()
  }

  getSnapshot = (): AppearanceSnapshot => {
    return this.stateSource.getSnapshot()
  }

  subscribe = (listener: () => void): (() => void) => {
    return this.stateSource.subscribe(listener)
  }

  setColorMode = (colorMode: AppearanceColorMode): void => {
    if (this.disposed || !isColorMode(colorMode)) return
    this.mutatedBeforeHydration = true
    if (this.colorMode !== colorMode) {
      this.colorMode = colorMode
      this.publish()
    }
    void this.persist(colorMode)
  }

  toggleDark = (): void => {
    const current = this.stateSource.getSnapshot()
    this.setColorMode(current.isDark ? "light" : "dark")
  }

  setForcedColorMode = (mode: AppearanceResolvedColorMode | null): void => {
    if (this.disposed) return
    const next = mode === "light" || mode === "dark" ? mode : null
    if (this.forcedColorMode === next) return
    this.forcedColorMode = next
    this.publish()
  }

  setPullRefreshIndicator = (config: PullRefreshIndicatorConfig): void => {
    if (this.disposed) return
    const next: PullRefreshIndicatorConfig =
      config.mode === "custom" && config.customSrc
        ? { mode: "custom", customSrc: config.customSrc }
        : config.mode === "spinner"
          ? { mode: "spinner" }
          : DEFAULT_PULL_REFRESH_INDICATOR
    if (
      this.pullRefreshIndicator.mode === next.mode &&
      this.pullRefreshIndicator.customSrc === next.customSrc
    ) {
      return
    }
    this.pullRefreshIndicator = next
    this.publish()
  }

  syncThemeColor = (): void => {
    if (this.disposed) return
    syncThemeColorMeta(resolveDocumentThemeColor(this.stateSource.getSnapshot().isDark))
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.detachMedia?.()
    this.detachMedia = null
  }

  private attachMediaListener(): void {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
    const mql = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = (event: MediaQueryListEvent) => {
      if (this.disposed) return
      if (this.systemDark === event.matches) return
      this.systemDark = event.matches
      if (this.colorMode !== "system") return
      this.publish()
    }
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange)
      this.detachMedia = () => mql.removeEventListener("change", onChange)
    }
  }

  private async hydrate(): Promise<void> {
    if (!this.storage) return
    try {
      const stored = await this.storage.local.getItem(STORAGE_KEY)
      if (this.disposed || this.mutatedBeforeHydration || !stored) return
      if (isColorMode(stored) && stored !== this.colorMode) {
        this.colorMode = stored
        this.publish()
      }
    } catch {
      // Ignore storage read errors; in-memory mode remains authoritative.
    }
  }

  private async persist(colorMode: AppearanceColorMode): Promise<void> {
    if (!this.storage) return
    try {
      await this.storage.local.setItem(STORAGE_KEY, colorMode)
    } catch {
      // Ignore storage write errors; in-memory mode remains authoritative.
    }
  }

  private publish(): void {
    const next = resolveSnapshot(
      this.colorMode,
      this.systemDark,
      this.pullRefreshIndicator,
      this.forcedColorMode
    )
    syncDocumentDarkClass(next.isDark, this.native)
    this.stateSource.set(next)
  }
}

export const appearanceRuntimePlugin = definePlugin({
  manifest: {
    id: APPEARANCE_RUNTIME_PLUGIN_ID,
    name: "Appearance runtime",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    entry: "index.js",
    provides: ["appearance"],
  },
  optionalInject: ["storage", "native"] as const,
  apply(ctx) {
    const registry = new AppearanceRegistry(ctx.storage, "system", ctx.native)
    ctx.set("appearance", registry)
    ctx.effect(() => () => {
      registry.dispose()
    })
  },
})
