import { resolveContributionText, type PluginI18nService, type PluginLocale } from "./i18n"
import type { ObservableSource } from "./observable"
import type {
  PluginNavigationContribution,
  PluginNavigationDefinition,
  PluginNavigationGroupContribution,
  PluginNavigationGroupLayout,
  PluginPageContribution,
} from "./ui"

export interface NavigationFilterContext {
  readonly pluginId: string
  readonly capability?: string
  readonly requiresProvider?: boolean
}

/**
 * Predicate registered by domain runtimes (such as academic capability/allowlist
 * policy) to filter pages and navigation items without coupling generic
 * navigation to school or provider concepts.
 */
export type NavigationFilter = (entry: NavigationFilterContext) => boolean

export interface NavigationSources {
  readonly pages: readonly PluginPageContribution[]
  readonly navigation: readonly PluginNavigationContribution[]
  readonly fallbackHref?: string
}

export interface NavigationTarget {
  readonly pluginId: string
  readonly pageId: string
  readonly source: "page" | "navigation"
}

export type PluginNavigationScope = "app" | "plugin"

export interface PluginNavigationService {
  readonly state: ObservableSource<number>
  sources(): NavigationSources
  resolve(id: string): NavigationTarget | undefined
  primary(): NavigationTarget | undefined
  landing(preference: string): string
  /**
   * Whether a concrete page passes the same provider/capability filters used
   * for semantic routes. Explicit `?plugin=…&page=…` deep links MUST check this
   * instead of looking the page up directly.
   */
  available(pluginId: string, pageId: string): boolean
  forScope<T extends PluginNavigationDefinition = PluginNavigationContribution>(
    scope: PluginNavigationScope,
    pluginId?: string
  ): readonly T[]
  registerFilter(filter: NavigationFilter): () => void
}

/**
 * Application navigation participates in global routing; plugin-scoped entries
 * only replace navigation while their plugin is active. An omitted scope is
 * application navigation, matching `PluginAppNavigationDefinition`.
 */
export function isAppNavigation(item: { readonly scope?: PluginNavigationScope }): boolean {
  return (item.scope ?? "app") === "app"
}

export const DEFAULT_NAVIGATION_GROUP_ORDER = [
  "main",
  "academic",
  "platform",
  "fees",
  "life",
  "tools",
  "fun",
  "extras",
  "plugins",
  "account",
] as const

export interface ResolvedNavigationGroup<T> {
  readonly group: string
  readonly title: string
  readonly layout: PluginNavigationGroupLayout
  readonly meta: PluginNavigationGroupContribution | undefined
  readonly items: readonly T[]
}

/**
 * Buckets navigation entries by group, resolves custom group metadata registered
 * via `ctx.ui.registerNavigationGroup`, and sorts groups deterministically so
 * desktop sidebars and mobile profile surfaces stay consistent.
 */
export function resolveNavigationGroups<T extends { readonly group: string }>(options: {
  readonly items: readonly T[]
  readonly navigationGroups: readonly PluginNavigationGroupContribution[]
  readonly locale: PluginLocale
  readonly i18n: Pick<PluginI18nService, "translate">
  readonly fallbackTitle: (group: string) => string
  readonly normalizeGroupId?: (group: string) => string
}): readonly ResolvedNavigationGroup<T>[] {
  const normalize = options.normalizeGroupId ?? ((id: string) => id)
  const groupMetaById = new Map<string, PluginNavigationGroupContribution>()
  for (const groupMeta of options.navigationGroups) {
    const normalizedId = normalize(groupMeta.id)
    if (!groupMetaById.has(normalizedId)) {
      groupMetaById.set(normalizedId, groupMeta)
    }
  }

  const buckets = new Map<string, T[]>()
  for (const item of options.items) {
    const bucketKey = normalize(item.group)
    const list = buckets.get(bucketKey)
    if (list) list.push(item)
    else buckets.set(bucketKey, [item])
  }

  const groupRank = (groupKey: string): number => {
    const registeredOrder = groupMetaById.get(groupKey)?.order
    if (registeredOrder !== undefined) return registeredOrder
    const knownIndex = (DEFAULT_NAVIGATION_GROUP_ORDER as readonly string[]).indexOf(groupKey)
    return knownIndex >= 0 ? knownIndex : 100
  }

  const sortedKeys = Array.from(buckets.keys()).sort(
    (a, b) => groupRank(a) - groupRank(b) || a.localeCompare(b)
  )

  return sortedKeys.map((groupKey) => {
    const meta = groupMetaById.get(groupKey)
    const title = meta
      ? resolveContributionText({
          dictionary: meta.dictionary,
          key: meta.titleKey,
          literal: meta.title ?? options.fallbackTitle(groupKey),
          locale: options.locale,
          pluginId: meta.pluginId,
          i18n: options.i18n,
        })
      : options.fallbackTitle(groupKey)
    return {
      group: groupKey,
      title,
      layout: meta?.layout ?? "list",
      meta,
      items: buckets.get(groupKey) ?? [],
    }
  })
}
