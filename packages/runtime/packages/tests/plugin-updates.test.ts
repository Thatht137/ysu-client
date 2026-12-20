import { describe, expect, it, vi } from "vitest"
import {
  PLUGIN_API_VERSION,
  type InstalledPluginSummary,
  type MarketplaceIndex,
  type PluginKeyValueStorage,
  type PluginPackageRuntime,
} from "@orahako/sdk"
import { createPluginUpdatesService, PLUGIN_UPDATES_CHECK_INTERVAL_MS } from "../src/plugin-updates"

function makeMemoryStorage(): PluginKeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value)
    },
    removeItem: async (key) => {
      data.delete(key)
    },
  }
}

function makeInstalled(id: string, version: string): InstalledPluginSummary {
  return {
    manifest: {
      id,
      name: id,
      version,
      apiVersion: PLUGIN_API_VERSION,
      kind: "feature",
      entry: "index.js",
    },
    installedAt: 1,
    fileCount: 1,
    byteSize: 100,
  }
}

function makeMarketIndex(plugins: Array<{ id: string; version: string }>): MarketplaceIndex {
  return {
    schemaVersion: 1,
    updatedAt: "2026-01-01T00:00:00Z",
    plugins: plugins.map((plugin) => ({
      id: plugin.id,
      name: plugin.id,
      summary: plugin.id,
      author: "test",
      trust: "verified",
      categories: [],
      versions: [
        {
          version: plugin.version,
          apiVersion: PLUGIN_API_VERSION,
          platforms: ["web"],
          zipUrl: `https://example.com/${plugin.id}-${plugin.version}.zip`,
          sha256: "0".repeat(64),
          size: 100,
          publishedAt: "2026-01-01T00:00:00Z",
        },
      ],
    })),
  }
}

function makePackageRuntime(options: {
  installed: () => readonly InstalledPluginSummary[]
  marketEnabled?: boolean
  updatesEnabled?: boolean
  marketUrl?: string
}): PluginPackageRuntime {
  return {
    installFromUrl: vi.fn(),
    applyPluginBundle: vi.fn(),
    assetUrl: () => undefined,
    nativeCapabilities: () => [],
    listInstalled: async () => options.installed(),
    appVersion: () => "1.0.0",
    marketUrl: () => options.marketUrl ?? "https://market.example/plugins.json",
    getMarketEnabled: () => options.marketEnabled ?? true,
    getUpdatesEnabled: () => options.updatesEnabled ?? true,
  }
}

describe("createPluginUpdatesService", () => {
  it("skips network fetch when no external plugins are installed", async () => {
    const loadMarket = vi.fn(async () => ({ index: makeMarketIndex([]) }))
    const service = createPluginUpdatesService({
      packageRuntime: makePackageRuntime({ installed: () => [] }),
      storage: makeMemoryStorage(),
      loadMarket,
      loadCachedMarket: () => undefined,
      platform: () => "web",
    })

    const updates = await service.check()
    expect(updates).toEqual([])
    expect(loadMarket).not.toHaveBeenCalled()
    expect(service.getSnapshot().count).toBe(0)
    service.dispose()
  })

  it("detects updates in background and respects check cooldown", async () => {
    let currentTime = 10_000
    let installed = [makeInstalled("community.music", "1.0.0")]
    const remoteIndex = makeMarketIndex([{ id: "community.music", version: "1.2.0" }])
    let cachedIndex: MarketplaceIndex | undefined
    const loadMarket = vi.fn(async () => {
      cachedIndex = remoteIndex
      return { index: remoteIndex }
    })

    const service = createPluginUpdatesService({
      packageRuntime: makePackageRuntime({ installed: () => installed }),
      storage: makeMemoryStorage(),
      loadMarket,
      loadCachedMarket: () => (cachedIndex ? { index: cachedIndex } : undefined),
      platform: () => "web",
      now: () => currentTime,
    })

    // First check fetches remote index because there is no cache yet.
    const first = await service.check()
    expect(loadMarket).toHaveBeenCalledTimes(1)
    expect(first).toHaveLength(1)
    expect(service.getSnapshot().count).toBe(1)

    // Second check within cooldown uses cached result without fetching again.
    currentTime += 60_000
    await service.check()
    expect(loadMarket).toHaveBeenCalledTimes(1)

    // After installing the new version, recompute clears the update count immediately.
    installed = [makeInstalled("community.music", "1.2.0")]
    await service.recompute()
    expect(service.getSnapshot().count).toBe(0)

    // After cooldown expires, check fetches again.
    currentTime += PLUGIN_UPDATES_CHECK_INTERVAL_MS
    await service.check()
    expect(loadMarket).toHaveBeenCalledTimes(2)
    service.dispose()
  })

  it("does not fetch when automatic updates are disabled unless forced", async () => {
    const cachedIndex = makeMarketIndex([{ id: "community.music", version: "1.1.0" }])
    const loadMarket = vi.fn(async () => ({
      index: makeMarketIndex([{ id: "community.music", version: "1.3.0" }]),
    }))

    const service = createPluginUpdatesService({
      packageRuntime: makePackageRuntime({
        installed: () => [makeInstalled("community.music", "1.0.0")],
        updatesEnabled: false,
      }),
      storage: makeMemoryStorage(),
      loadMarket,
      loadCachedMarket: () => ({ index: cachedIndex }),
      platform: () => "web",
    })

    await service.check({ force: false })
    expect(loadMarket).not.toHaveBeenCalled()
    expect(service.getSnapshot().count).toBe(1)
    expect(service.getSnapshot().updates[0]?.release.version).toBe("1.1.0")

    await service.check({ force: true })
    expect(loadMarket).toHaveBeenCalledTimes(1)
    expect(service.getSnapshot().updates[0]?.release.version).toBe("1.3.0")
    service.dispose()
  })
})
