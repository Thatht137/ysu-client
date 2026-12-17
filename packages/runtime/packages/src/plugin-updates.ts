import {
  createObservableSource,
  definePlugin,
  findAvailableUpdates,
  getHostPlatform,
  loadCachedPluginMarket,
  loadPluginMarket,
  PLUGIN_API_VERSION,
  type AvailablePluginUpdate,
  type MarketplaceIndex,
  type PluginKeyValueStorage,
  type PluginPackageRuntime,
  type PluginPlatform,
  type PluginUpdatesCheckOptions,
  type PluginUpdatesService,
  type PluginUpdatesSnapshot,
} from "@orahako/sdk"

export const PLUGIN_UPDATES_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const STARTUP_CHECK_DELAY_MS = 1_500
const LAST_CHECKED_STORAGE_KEY = "lastCheckedAt"

export interface PluginUpdatesControllerOptions {
  readonly packageRuntime: PluginPackageRuntime
  readonly storage?: PluginKeyValueStorage
  readonly checkIntervalMs?: number
  readonly loadMarket?: (indexUrl: string) => Promise<{ readonly index: MarketplaceIndex }>
  readonly loadCachedMarket?: (indexUrl: string) => { readonly index: MarketplaceIndex } | undefined
  readonly platform?: () => PluginPlatform
  readonly now?: () => number
}

function resolveMarketUrl(packageRuntime: PluginPackageRuntime): string {
  if (packageRuntime.getMarketEnabled?.() === false) return ""
  const custom = (packageRuntime.getCustomMarketUrl?.() ?? "").trim()
  if (custom) return custom
  return (packageRuntime.marketUrl?.() ?? "").trim()
}

function updatesEqual(
  left: readonly AvailablePluginUpdate[],
  right: readonly AvailablePluginUpdate[]
): boolean {
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) {
    const a = left[i]!
    const b = right[i]!
    if (
      a.plugin.id !== b.plugin.id ||
      a.currentVersion !== b.currentVersion ||
      a.release.version !== b.release.version
    ) {
      return false
    }
  }
  return true
}

export function createPluginUpdatesService(
  options: PluginUpdatesControllerOptions
): PluginUpdatesService & { dispose(): void } {
  const {
    packageRuntime,
    storage,
    checkIntervalMs = PLUGIN_UPDATES_CHECK_INTERVAL_MS,
    loadMarket = (indexUrl: string) => loadPluginMarket(indexUrl),
    loadCachedMarket = (indexUrl: string) => loadCachedPluginMarket(indexUrl),
    platform = getHostPlatform,
    now = () => Date.now(),
  } = options

  let disposed = false
  let lastCheckedAt = 0
  let lastCheckedLoaded = false
  let lastKnownIndex: MarketplaceIndex | undefined
  let inflightCheck: Promise<readonly AvailablePluginUpdate[]> | null = null

  let currentSnapshot: PluginUpdatesSnapshot = {
    updates: [],
    count: 0,
    checking: false,
    lastCheckedAt: 0,
  }

  const state = createObservableSource<PluginUpdatesSnapshot>(currentSnapshot)

  const commit = (partial: Partial<PluginUpdatesSnapshot>): void => {
    if (disposed) return
    const nextUpdates = partial.updates ?? currentSnapshot.updates
    const nextChecking = partial.checking ?? currentSnapshot.checking
    const nextLastCheckedAt = partial.lastCheckedAt ?? currentSnapshot.lastCheckedAt
    if (
      updatesEqual(currentSnapshot.updates, nextUpdates) &&
      currentSnapshot.checking === nextChecking &&
      currentSnapshot.lastCheckedAt === nextLastCheckedAt
    ) {
      return
    }
    currentSnapshot = {
      updates: nextUpdates,
      count: nextUpdates.length,
      checking: nextChecking,
      lastCheckedAt: nextLastCheckedAt,
    }
    state.set(currentSnapshot)
  }

  const ensureLastCheckedLoaded = async (): Promise<number> => {
    if (lastCheckedLoaded) return lastCheckedAt
    lastCheckedLoaded = true
    if (!storage) return lastCheckedAt
    try {
      const raw = await storage.getItem(LAST_CHECKED_STORAGE_KEY)
      const parsed = raw ? Number(raw) : 0
      if (Number.isFinite(parsed) && parsed > 0) {
        lastCheckedAt = parsed
        commit({ lastCheckedAt })
      }
    } catch {
      // Ignore storage read errors.
    }
    return lastCheckedAt
  }

  const persistLastCheckedAt = async (timestamp: number): Promise<void> => {
    lastCheckedAt = timestamp
    commit({ lastCheckedAt: timestamp })
    if (!storage) return
    try {
      await storage.setItem(LAST_CHECKED_STORAGE_KEY, String(timestamp))
    } catch {
      // Ignore storage write errors.
    }
  }

  const computeFromIndex = async (
    marketIndex?: MarketplaceIndex
  ): Promise<readonly AvailablePluginUpdate[]> => {
    const installed = (await packageRuntime.listInstalled?.()) ?? []
    if (installed.length === 0) {
      commit({ updates: [] })
      return []
    }

    const url = resolveMarketUrl(packageRuntime)
    const index = marketIndex ?? (url ? loadCachedMarket(url)?.index : undefined) ?? lastKnownIndex
    if (!index) {
      commit({ updates: [] })
      return []
    }
    lastKnownIndex = index

    const appVersion = packageRuntime.appVersion?.() ?? "0.0.0"
    const updates = findAvailableUpdates(
      index,
      installed.map((item) => ({
        id: item.manifest.id,
        version: item.manifest.version,
      })),
      appVersion,
      platform(),
      packageRuntime.nativeCapabilities()
    )
    commit({ updates })
    return updates
  }

  const check = async (
    checkOptions: PluginUpdatesCheckOptions = {}
  ): Promise<readonly AvailablePluginUpdate[]> => {
    if (disposed) return []

    if (checkOptions.marketIndex) {
      const updates = await computeFromIndex(checkOptions.marketIndex)
      await persistLastCheckedAt(now())
      return updates
    }

    if (inflightCheck) return inflightCheck

    const run = (async (): Promise<readonly AvailablePluginUpdate[]> => {
      const installed = (await packageRuntime.listInstalled?.()) ?? []
      if (installed.length === 0) {
        commit({ updates: [] })
        return []
      }

      const url = resolveMarketUrl(packageRuntime)
      if (!url) {
        commit({ updates: [] })
        return []
      }

      const cached = loadCachedMarket(url)?.index
      if (cached) {
        await computeFromIndex(cached)
      }

      const lastChecked = await ensureLastCheckedLoaded()
      const updatesAllowed = packageRuntime.getUpdatesEnabled?.() !== false
      const due = !cached || now() - lastChecked >= checkIntervalMs
      if (!checkOptions.force && (!updatesAllowed || !due)) {
        return currentSnapshot.updates
      }

      commit({ checking: true })
      try {
        const result = await loadMarket(url)
        const updates = await computeFromIndex(result.index)
        await persistLastCheckedAt(now())
        return updates
      } catch {
        return currentSnapshot.updates
      } finally {
        commit({ checking: false })
      }
    })()

    inflightCheck = run
    try {
      return await run
    } finally {
      if (inflightCheck === run) {
        inflightCheck = null
      }
    }
  }

  return {
    state,
    getSnapshot: () => currentSnapshot,
    check,
    recompute: (marketIndex?: MarketplaceIndex) => computeFromIndex(marketIndex),
    dispose() {
      disposed = true
      inflightCheck = null
      lastKnownIndex = undefined
    },
  }
}

export const pluginUpdatesRuntimePlugin = definePlugin({
  manifest: {
    id: "orahako.runtime.plugin-updates",
    name: "Plugin update checker",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    entry: "index.js",
    inject: ["packageRuntime", "pluginManager", "storage"],
    provides: ["pluginUpdates"],
  },
  inject: ["packageRuntime", "pluginManager", "storage"] as const,
  apply(ctx) {
    const service = createPluginUpdatesService({
      packageRuntime: ctx.packageRuntime,
      storage: ctx.storage.local,
    })
    ctx.set("pluginUpdates", service)

    // Immediately compute from local cache with zero network overhead.
    void service.recompute()

    // Defer background network check slightly so startup rendering stays uncontested.
    const startupTimer = setTimeout(() => {
      void service.check({ force: false })
    }, STARTUP_CHECK_DELAY_MS)

    const unsubscribePlugins = ctx.pluginManager.state.subscribe(() => {
      void service.recompute()
    })
    const unsubscribePrefs = ctx.packageRuntime.preferenceState?.subscribe(() => {
      void service.recompute()
    })

    ctx.effect(() => () => {
      clearTimeout(startupTimer)
      unsubscribePlugins()
      unsubscribePrefs?.()
      service.dispose()
    })
  },
})
