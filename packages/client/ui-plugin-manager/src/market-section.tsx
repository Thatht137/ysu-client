import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Cpu,
  Download,
  Flame,
  FlaskConical,
  GraduationCap,
  Layers,
  LayoutGrid,
  Palette,
  Plug,
  Puzzle,
  Search,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  Wrench,
  X,
  Zap,
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react"
import semver from "semver"
import {
  selectCompatibleRelease,
  type MarketplaceBundle,
  type MarketplaceCategory,
  type MarketplacePlugin,
  type MarketplacePluginStats,
  type PluginCompatibilityResult,
  type PluginFormFactor,
  type PluginKind,
  type PluginLocale,
  type PluginMarketResult,
  type PluginMarketToolbarSlotOwner,
  type PluginMarketViewSlotOwner,
  type PluginPlatform,
  type TranslationKeyOf,
} from "@orahako/sdk"
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  GroupedList,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  ResponsiveModal,
  ResponsiveModalBody,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
  Skeleton,
  Spinner,
  Switch,
  useBackHandler,
  useHaptics,
  useIsMobile,
} from "@orahako/ui-primitives"
import {
  groupByPluginCategory,
  pluginCategory,
  resolveCategoryIconName,
  resolveCategoryLabel,
  resolvePluginCategories,
  type PluginCategory,
} from "./categories"
import type { PluginsDictionary } from "./dictionary"
import {
  collectBundlePluginIds,
  formatDownloadCount,
  formatPublishedRelative,
  matchesMarketSearch,
  pluginAppearanceRoles,
  selectActiveFeaturedItems,
  selectRecentMarketPlugins,
  sortMarketPlugins,
  type MarketSortMode,
} from "./market-helpers"
import { CategoryCardsGrid, type CategoryCardItem } from "./category-cards"
import { FeaturedSpotlightSection } from "./featured-cards"
import { exclusiveFormFactor, WithdrawnNotice } from "./shared"

type TranslateFn = (
  key: TranslationKeyOf<PluginsDictionary>,
  params?: Record<string, string | number>
) => string

type StatusKey = Extract<
  TranslationKeyOf<PluginsDictionary>,
  "registered" | "waiting" | "active" | "starting" | "disabled" | "failed"
>

const STATUS_KEYS: Readonly<Record<string, StatusKey>> = {
  registered: "registered",
  waiting: "waiting",
  active: "active",
  starting: "starting",
  disabled: "disabled",
  failed: "failed",
}

const CATEGORY_ICONS: Readonly<Record<string, ComponentType<{ className?: string }>>> = {
  palette: Palette,
  compass: Compass,
  sparkles: Sparkles,
  zap: Zap,
  "graduation-cap": GraduationCap,
  puzzle: Puzzle,
  plug: Plug,
  cpu: Cpu,
  flame: Flame,
  "flask-conical": FlaskConical,
  skull: Skull,
  wrench: Wrench,
  tag: Tag,
}

export interface MarketInstalledLookup {
  readonly id: string
  readonly name: string
  readonly version: string
  readonly status: string
  readonly kind?: PluginKind
  readonly formFactors?: readonly PluginFormFactor[]
}

export interface MarketSectionProps {
  readonly mode?: "discover" | "categories"
  readonly initialCategory?: PluginCategory | "all" | null
  readonly onCategorySelectionChange?: (category: PluginCategory | "all" | null) => void
  readonly searchOpen?: boolean
  readonly onSearchOpenChange?: (open: boolean) => void
  readonly t: TranslateFn
  readonly locale: PluginLocale
  readonly market: PluginMarketResult | undefined
  readonly marketStats?: Readonly<Record<string, MarketplacePluginStats>>
  readonly marketOffline: boolean
  readonly marketError: string | undefined
  readonly compatiblePlugins: readonly MarketplacePlugin[]
  readonly compatibilityById?: ReadonlyMap<string, PluginCompatibilityResult>
  readonly recommendedBundles: readonly MarketplaceBundle[]
  readonly scopeId?: string | null
  readonly installedRows: readonly MarketInstalledLookup[]
  readonly availableUpdatesCount?: number
  readonly appVersion: string
  readonly platform: PluginPlatform
  readonly nativeCapabilities: readonly string[]
  readonly busyId: string | null
  readonly installing: readonly string[]
  readonly locked: boolean
  readonly pinnedInstalledIds?: ReadonlySet<string>
  readonly onResetPinnedInstalled?: () => void
  readonly onInstallRelease: (plugin: MarketplacePlugin, isUpdate: boolean) => void
  readonly onEnableBundle: (bundle: MarketplaceBundle) => void
  readonly onOpenPluginDetail?: (id: string) => void
  readonly onSwitchToInstalled?: () => void
  readonly onOpenCategories?: (category?: PluginCategory | "all") => void
  readonly renderAppearanceAction: (
    pluginId: string,
    status: string,
    pluginName: string,
    formFactors?: readonly PluginFormFactor[]
  ) => ReactNode
  readonly renderToolbarSlot?: (owner: PluginMarketToolbarSlotOwner) => ReactNode
  readonly renderMarketViewSlot?: (
    owner: PluginMarketViewSlotOwner,
    children: ReactNode
  ) => ReactNode
}

const CATEGORY_ICON_TONES: Readonly<Record<string, string>> = {
  system: "bg-muted/70 text-muted-foreground",
  appearance: "bg-violet-500/12 text-violet-600 dark:bg-violet-400/16 dark:text-violet-300",
  campus: "bg-primary/12 text-primary dark:bg-primary/16 dark:text-primary",
  academic: "bg-primary/12 text-primary dark:bg-primary/16 dark:text-primary",
  study: "bg-primary/12 text-primary dark:bg-primary/16 dark:text-primary",
  tools: "bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300",
  utility: "bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300",
  productivity: "bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300",
  toybox: "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  entertainment: "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  game: "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  fun: "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  media: "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  lifestyle: "bg-rose-500/12 text-rose-600 dark:bg-rose-400/16 dark:text-rose-300",
  life: "bg-rose-500/12 text-rose-600 dark:bg-rose-400/16 dark:text-rose-300",
}

const FALLBACK_ICON_TONE_PALETTE = [
  "bg-primary/12 text-primary dark:bg-primary/16 dark:text-primary",
  "bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300",
  "bg-violet-500/12 text-violet-600 dark:bg-violet-400/16 dark:text-violet-300",
  "bg-amber-500/12 text-amber-600 dark:bg-amber-400/16 dark:text-amber-300",
  "bg-rose-500/12 text-rose-600 dark:bg-rose-400/16 dark:text-rose-300",
] as const

function resolveCategoryIconTone(category: string): string {
  const key = category.toLowerCase()
  if (CATEGORY_ICON_TONES[key]) return CATEGORY_ICON_TONES[key]
  let hash = 0
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  return FALLBACK_ICON_TONE_PALETTE[hash % FALLBACK_ICON_TONE_PALETTE.length]!
}

export function PluginIcon({
  icon,
  category,
  iconName,
  size = "md",
}: {
  readonly icon?: string
  readonly category: PluginCategory
  readonly iconName?: string
  readonly size?: "sm" | "md" | "lg"
}) {
  const [failedSrc, setFailedSrc] = useState<string | undefined>()
  const FallbackIcon =
    CATEGORY_ICONS[iconName ?? resolveCategoryIconName(category) ?? "puzzle"] ?? Puzzle
  const tone = resolveCategoryIconTone(category)
  const boxSize =
    size === "sm"
      ? "size-8 rounded-lg"
      : size === "lg"
        ? "size-14 rounded-2xl"
        : "size-11 rounded-[13px]"
  const iconSize = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5"

  if (icon && icon !== failedSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- external plugin icons inside package cannot use next/image
      <img
        src={icon}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(icon)}
        className={cn(
          boxSize,
          "shrink-0 bg-muted/60 object-cover ring-1 ring-black/5 dark:ring-white/8"
        )}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center ring-1 ring-black/4 dark:ring-white/6",
        boxSize,
        tone
      )}
    >
      <FallbackIcon className={iconSize} />
    </span>
  )
}

export function MarketSection(props: MarketSectionProps) {
  const {
    mode = "categories",
    initialCategory = null,
    onCategorySelectionChange,
    searchOpen,
    onSearchOpenChange,
    t,
    locale,
    market,
    marketStats,
    marketOffline,
    marketError,
    compatiblePlugins,
    compatibilityById,
    recommendedBundles,
    scopeId,
    installedRows,
    availableUpdatesCount = 0,
    appVersion,
    platform,
    nativeCapabilities,
    busyId,
    installing,
    locked,
    pinnedInstalledIds,
    onResetPinnedInstalled,
    onInstallRelease,
    onEnableBundle,
    onOpenPluginDetail,
    onSwitchToInstalled,
    onOpenCategories,
    renderAppearanceAction,
    renderToolbarSlot,
    renderMarketViewSlot,
  } = props

  const isMobile = useIsMobile()
  const performHaptic = useHaptics()
  const currentFormFactor: PluginFormFactor = isMobile ? "mobile" : "desktop"
  const [searchQuery, setSearchQuery] = useState("")
  const [localSearchOpen, setLocalSearchOpen] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<PluginCategory | "all" | null>(
    initialCategory
  )
  const [categoryTransition, setCategoryTransition] = useState<"none" | "next" | "prev">("none")
  const [hideInstalled, setHideInstalled] = useState(false)
  const [onlyCurrentFormFactor, setOnlyCurrentFormFactor] = useState(false)
  const [showIncompatible, setShowIncompatible] = useState(false)
  const [sortMode, setSortMode] = useState<MarketSortMode>("recommended")
  const [filterModalOpen, setFilterModalOpen] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set())
  const [bundlesExpanded, setBundlesExpanded] = useState(false)
  const [activeBundle, setActiveBundle] = useState<MarketplaceBundle | null>(null)
  const [renderedBundle, setRenderedBundle] = useState<MarketplaceBundle | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const updateSelectedCategory = useCallback(
    (next: PluginCategory | "all" | null) => {
      setCategoryTransition((prev) => {
        if (next === selectedCategory) return prev
        if (selectedCategory === null && next !== null) return "next"
        if (selectedCategory !== null && next === null) return "prev"
        return "next"
      })
      setSelectedCategory(next)
      onCategorySelectionChange?.(next)
    },
    [onCategorySelectionChange, selectedCategory]
  )

  const effectiveSearchOpen = (searchOpen ?? localSearchOpen) || searchQuery.length > 0
  const prevSearchOpenRef = useRef(effectiveSearchOpen)

  const closeSearch = useCallback(() => {
    setSearchQuery("")
    if (onSearchOpenChange) {
      onSearchOpenChange(false)
    } else {
      setLocalSearchOpen(false)
    }
  }, [onSearchOpenChange])

  useBackHandler(closeSearch, effectiveSearchOpen)

  useEffect(() => {
    setSelectedCategory(initialCategory)
  }, [initialCategory])

  useEffect(() => {
    const opened = effectiveSearchOpen && !prevSearchOpenRef.current
    prevSearchOpenRef.current = effectiveSearchOpen
    if (!opened) return
    searchInputRef.current?.focus?.()
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
    if (typeof document !== "undefined") {
      const shellMain = document.querySelector<HTMLElement>("[data-shell-main]")
      shellMain?.scrollTo?.({ top: 0, behavior: "smooth" })
    }
  }, [effectiveSearchOpen])

  if (activeBundle !== null && activeBundle !== renderedBundle) {
    setRenderedBundle(activeBundle)
  }

  const installedById = useMemo(
    () => new Map(installedRows.map((row) => [row.id, row])),
    [installedRows]
  )
  const installedIds = useMemo<ReadonlySet<string>>(
    () => new Set(installedRows.map((row) => row.id)),
    [installedRows]
  )

  const hasIncompatiblePlugins = useMemo(
    () =>
      compatiblePlugins.some((plugin) => compatibilityById?.get(plugin.id)?.compatible === false),
    [compatibilityById, compatiblePlugins]
  )

  const effectiveShowIncompatible =
    mode === "categories" && showIncompatible && hasIncompatiblePlugins

  const displayablePlugins = useMemo(
    () =>
      effectiveShowIncompatible
        ? compatiblePlugins
        : compatiblePlugins.filter(
            (plugin) => compatibilityById?.get(plugin.id)?.compatible !== false
          ),
    [compatibilityById, compatiblePlugins, effectiveShowIncompatible]
  )

  const hasOtherFormFactorPlugins = useMemo(
    () =>
      displayablePlugins.some((plugin) => {
        const release = selectCompatibleRelease(plugin, appVersion, platform, nativeCapabilities)
        const exclusive = exclusiveFormFactor(release?.formFactors)
        return exclusive !== undefined && exclusive !== currentFormFactor
      }),
    [appVersion, displayablePlugins, currentFormFactor, nativeCapabilities, platform]
  )

  const marketById = useMemo(
    () => new Map((market?.index.plugins ?? []).map((plugin) => [plugin.id, plugin])),
    [market]
  )

  const bundlePluginIds = useMemo(
    () => collectBundlePluginIds(recommendedBundles),
    [recommendedBundles]
  )

  const categories = useMemo(() => resolvePluginCategories(market?.index.categories), [market])

  const allCategoryGroups = useMemo(
    () => groupByPluginCategory(displayablePlugins, categories),
    [displayablePlugins, categories]
  )

  const effectiveCategory: PluginCategory | "all" =
    selectedCategory === null ||
    selectedCategory === "all" ||
    allCategoryGroups.some((group) => group.id === selectedCategory)
      ? (selectedCategory ?? "all")
      : "all"

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const isCategoryDirectory =
    mode === "categories" &&
    normalizedQuery.length === 0 &&
    selectedCategory === null &&
    allCategoryGroups.length > 1

  const canReturnToDirectory =
    mode === "categories" &&
    normalizedQuery.length === 0 &&
    selectedCategory !== null &&
    allCategoryGroups.length > 1

  const returnToDirectory = useCallback(() => {
    updateSelectedCategory(null)
  }, [updateSelectedCategory])

  useBackHandler(
    returnToDirectory,
    canReturnToDirectory && !filterModalOpen && !effectiveSearchOpen
  )

  const effectiveOnlyCurrentFormFactor = onlyCurrentFormFactor && hasOtherFormFactorPlugins

  const activeFilterCount =
    (hideInstalled ? 1 : 0) +
    (effectiveOnlyCurrentFormFactor ? 1 : 0) +
    (effectiveShowIncompatible ? 1 : 0) +
    (sortMode !== "recommended" ? 1 : 0)

  const isFiltering =
    mode === "categories"
      ? normalizedQuery.length > 0 ||
        effectiveCategory !== "all" ||
        hideInstalled ||
        effectiveOnlyCurrentFormFactor ||
        effectiveShowIncompatible
      : normalizedQuery.length > 0

  const hasStats = Boolean(marketStats && Object.keys(marketStats).length > 0)
  const effectiveSortMode: MarketSortMode =
    !hasStats && (sortMode === "popular" || sortMode === "trending") ? "recommended" : sortMode

  const sortOptions = useMemo(
    () => ({
      sortMode: mode === "categories" ? effectiveSortMode : ("recommended" as const),
      locale,
      appVersion,
      platform,
      nativeCapabilities,
      currentFormFactor,
      installedById,
      bundlePluginIds,
      pinnedInstalledIds,
      statsById: marketStats,
    }),
    [
      appVersion,
      bundlePluginIds,
      currentFormFactor,
      effectiveSortMode,
      installedById,
      locale,
      marketStats,
      mode,
      nativeCapabilities,
      pinnedInstalledIds,
      platform,
    ]
  )

  const sortSelectItems = useMemo(
    () => [
      { value: "recommended", label: t("marketSortRecommended") },
      ...(hasStats
        ? [
            { value: "popular", label: t("marketSortPopular") },
            { value: "trending", label: t("marketSortTrending") },
          ]
        : []),
      { value: "updated", label: t("marketSortUpdated") },
      { value: "name", label: t("marketSortName") },
    ],
    [hasStats, t]
  )

  const filteredPlugins = useMemo(() => {
    const matched = displayablePlugins.filter((plugin) => {
      if (
        mode === "categories" &&
        effectiveCategory !== "all" &&
        pluginCategory(plugin, categories) !== effectiveCategory
      ) {
        return false
      }
      if (
        mode === "categories" &&
        hideInstalled &&
        installedById.has(plugin.id) &&
        !pinnedInstalledIds?.has(plugin.id)
      ) {
        return false
      }
      if (mode === "categories" && effectiveOnlyCurrentFormFactor) {
        const release = selectCompatibleRelease(plugin, appVersion, platform, nativeCapabilities)
        const exclusive = exclusiveFormFactor(release?.formFactors)
        if (exclusive !== undefined && exclusive !== currentFormFactor) {
          return false
        }
      }
      if (normalizedQuery) {
        const installedKind = installedById.get(plugin.id)?.kind
        if (!matchesMarketSearch(plugin, normalizedQuery, locale, categories, installedKind)) {
          return false
        }
      }
      return true
    })
    return sortMarketPlugins(matched, sortOptions)
  }, [
    appVersion,
    categories,
    currentFormFactor,
    displayablePlugins,
    effectiveCategory,
    effectiveOnlyCurrentFormFactor,
    hideInstalled,
    installedById,
    locale,
    mode,
    nativeCapabilities,
    normalizedQuery,
    pinnedInstalledIds,
    platform,
    sortOptions,
  ])

  const filteredGroups = useMemo(
    () => groupByPluginCategory(filteredPlugins, categories),
    [categories, filteredPlugins]
  )

  const activeFeaturedItems = useMemo(
    () =>
      selectActiveFeaturedItems(market?.index.featured, compatiblePlugins, {
        scopeId,
      }),
    [compatiblePlugins, market?.index.featured, scopeId]
  )

  const featuredPluginIds = useMemo(
    () => new Set(activeFeaturedItems.map((entry) => entry.plugin.id)),
    [activeFeaturedItems]
  )

  const recentPlugins = useMemo(() => {
    const nonFeatured = displayablePlugins.filter((plugin) => !featuredPluginIds.has(plugin.id))
    const pool = nonFeatured.length > 0 ? nonFeatured : displayablePlugins
    return selectRecentMarketPlugins(pool, {
      appVersion,
      platform,
      nativeCapabilities,
      bundlePluginIds,
      locale,
      limit: isMobile ? 5 : 4,
    })
  }, [
    appVersion,
    bundlePluginIds,
    displayablePlugins,
    featuredPluginIds,
    isMobile,
    locale,
    nativeCapabilities,
    platform,
  ])

  const discoverAppearancePlugins = useMemo(() => {
    const matching = displayablePlugins.filter(
      (plugin) => pluginCategory(plugin, categories) === "appearance"
    )
    return sortMarketPlugins(matching, sortOptions)
  }, [categories, displayablePlugins, sortOptions])

  const discoverExplorePlugins = useMemo(() => {
    const matching = displayablePlugins.filter(
      (plugin) => pluginCategory(plugin, categories) !== "appearance"
    )
    return sortMarketPlugins(matching, sortOptions)
  }, [categories, displayablePlugins, sortOptions])

  const categoryCardItems = useMemo<CategoryCardItem[]>(
    () => [
      ...allCategoryGroups.map((group) => {
        const iconName = resolveCategoryIconName(group.id, categories)
        const Icon = CATEGORY_ICONS[iconName ?? "puzzle"] ?? Puzzle
        return {
          id: group.id,
          label: resolveCategoryLabel(group.id, locale, categories),
          count: group.plugins.length,
          Icon,
        }
      }),
      {
        id: "all",
        label: t("marketBrowseAllPlugins"),
        count: displayablePlugins.length,
        Icon: LayoutGrid,
      },
    ],
    [allCategoryGroups, categories, displayablePlugins.length, locale, t]
  )

  const recentPluginColumns = useMemo(() => {
    const columns: MarketplacePlugin[][] = []
    for (let i = 0; i < recentPlugins.length; i += 2) {
      columns.push(recentPlugins.slice(i, i + 2))
    }
    return columns
  }, [recentPlugins])

  const resetFilters = () => {
    setSearchQuery("")
    updateSelectedCategory("all")
    setHideInstalled(false)
    setOnlyCurrentFormFactor(false)
    setShowIncompatible(false)
    setSortMode("recommended")
    onResetPinnedInstalled?.()
  }

  const slotCategories = useMemo<readonly MarketplaceCategory[]>(
    () =>
      categories.map((cat) => ({
        id: cat.id,
        labels: cat.labels,
        ...(cat.icon ? { icon: cat.icon } : {}),
      })),
    [categories]
  )

  const marketToolbarOwner = useMemo<PluginMarketToolbarSlotOwner>(
    () => ({
      mode,
      selectedCategory: effectiveCategory,
      searchQuery,
      hideInstalled,
      plugins: compatiblePlugins,
      filteredPlugins,
      bundles: recommendedBundles,
      categories: slotCategories,
      ...(marketStats ? { stats: marketStats } : {}),
    }),
    [
      compatiblePlugins,
      effectiveCategory,
      filteredPlugins,
      hideInstalled,
      marketStats,
      mode,
      recommendedBundles,
      searchQuery,
      slotCategories,
    ]
  )

  const marketViewOwner = useMemo<PluginMarketViewSlotOwner>(
    () => ({
      ...marketToolbarOwner,
      installedIds,
      openPluginDetail: (id: string) => onOpenPluginDetail?.(id),
      selectCategory: (category: string) =>
        updateSelectedCategory(category as PluginCategory | "all"),
    }),
    [installedIds, marketToolbarOwner, onOpenPluginDetail, updateSelectedCategory]
  )

  const toggleGroupExpanded = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const getBundleStats = (bundle: MarketplaceBundle) => {
    let enabledCount = 0
    for (const id of bundle.pluginIds) {
      const row = installedById.get(id)
      if (row?.status === "active" || row?.status === "starting") {
        enabledCount += 1
      }
    }
    const totalCount = bundle.pluginIds.length
    const complete = totalCount > 0 && enabledCount === totalCount
    const names = bundle.pluginIds
      .map((id) => installedById.get(id)?.name ?? marketById.get(id)?.name ?? id)
      .join(" · ")
    return { enabledCount, totalCount, complete, names }
  }

  const renderPluginContent = (
    plugin: MarketplacePlugin,
    options: {
      readonly inGrid: boolean
      readonly showFreshTag?: boolean
      readonly cardClassName?: string
    }
  ) => {
    const { inGrid, showFreshTag = false, cardClassName } = options
    const release = selectCompatibleRelease(plugin, appVersion, platform, nativeCapabilities)
    if (!release && !plugin.withdrawn) return null
    const installed = installedById.get(plugin.id)
    const hasUpdate = Boolean(
      installed && release && !plugin.withdrawn && semver.gt(release.version, installed.version)
    )
    const appearanceAction =
      installed && !hasUpdate
        ? renderAppearanceAction(
            plugin.id,
            installed.status,
            plugin.name,
            release?.formFactors ?? installed.formFactors
          )
        : null
    const exclusive = exclusiveFormFactor(release?.formFactors)
    const compatibility = compatibilityById?.get(plugin.id)
    const isIncompatible = compatibility?.compatible === false
    const isPluginInstalling = installing.includes(plugin.id) || busyId === plugin.id
    const category = pluginCategory(plugin, categories)
    const categoryIconName = resolveCategoryIconName(category, categories)
    const roles = pluginAppearanceRoles(plugin, installed?.kind)
    const freshDateLabel = showFreshTag
      ? formatPublishedRelative(release?.publishedAt, t)
      : undefined

    const isInstalledCurrent = Boolean(installed && !hasUpdate)
    const actionControl = appearanceAction ?? (
      <Button
        size="sm"
        variant="ghost"
        disabled={locked || isIncompatible || Boolean(plugin.withdrawn) || isInstalledCurrent}
        onClick={() => onInstallRelease(plugin, hasUpdate)}
        className={cn(
          "h-7.5 rounded-full px-3.5 text-xs font-medium shadow-none",
          isInstalledCurrent || isIncompatible || Boolean(plugin.withdrawn)
            ? "bg-muted/70 text-muted-foreground hover:bg-muted/70"
            : "bg-primary/12 text-primary hover:bg-primary/20 hover:text-primary dark:bg-primary/16 dark:hover:bg-primary/24"
        )}
      >
        {isPluginInstalling && <Spinner data-icon="inline-start" />}
        {t(
          isPluginInstalling
            ? hasUpdate
              ? "updating"
              : "installing"
            : hasUpdate
              ? "update"
              : installed
                ? "installedBadge"
                : "install"
        )}
      </Button>
    )

    const downloadCount = marketStats?.[plugin.id]?.downloadsTotal ?? 0
    const showVersionDelta = Boolean(hasUpdate && installed && release)
    const hasMetaLine = Boolean(
      plugin.author || showVersionDelta || freshDateLabel || downloadCount > 0
    )

    const body = (
      <div className={cn("flex flex-col gap-2", inGrid ? "h-full justify-center" : "py-3")}>
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            data-market-detail={plugin.id}
            onClick={() => onOpenPluginDetail?.(plugin.id)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left transition-opacity hover:opacity-85"
          >
            <div className="shrink-0">
              <PluginIcon icon={plugin.icon} category={category} iconName={categoryIconName} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 overflow-hidden">
                <span className="min-w-0 truncate text-[15px] leading-snug font-medium text-foreground">
                  {plugin.name}
                </span>
                {showFreshTag && (
                  <Badge
                    variant="secondary"
                    className="h-4.5 shrink-0 rounded-full bg-primary/12 px-1.5 text-[10px] font-medium text-primary dark:bg-primary/18"
                  >
                    {t(plugin.versions.length <= 1 ? "marketBadgeNew" : "marketBadgeUpdated")}
                  </Badge>
                )}
                {roles.map((role) => (
                  <Badge
                    key={role}
                    variant="secondary"
                    data-market-role={role}
                    className="h-4.5 shrink-0 rounded-full px-1.5 text-[10px] font-normal"
                  >
                    {t(role === "theme" ? "marketRoleTheme" : "marketRoleShell")}
                  </Badge>
                ))}
                {plugin.trust === "unreviewed" && (
                  <Badge
                    variant="outline"
                    data-plugin-trust="unreviewed"
                    className="h-4.5 shrink-0 rounded-full border-amber-500/35 bg-amber-500/12 px-1.5 text-[10px] font-medium text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
                  >
                    {t("unreviewedBadge")}
                  </Badge>
                )}
                {plugin.withdrawn && (
                  <Badge
                    variant="outline"
                    data-plugin-withdrawn={plugin.id}
                    className="h-4.5 shrink-0 rounded-full border-destructive/35 bg-destructive/10 px-1.5 text-[10px] font-medium text-destructive"
                  >
                    {t("withdrawnBadge")}
                  </Badge>
                )}
                {exclusive && (
                  <Badge
                    variant="secondary"
                    className="h-4.5 shrink-0 rounded-full px-1.5 text-[10px]"
                  >
                    {t(exclusive === "desktop" ? "desktopOnly" : "mobileOnly")}
                  </Badge>
                )}
                {isIncompatible && (
                  <Badge
                    variant="outline"
                    data-plugin-incompatible={plugin.id}
                    className="h-4.5 shrink-0 rounded-full border-border/80 bg-muted/60 px-1.5 text-[10px] font-normal text-muted-foreground"
                  >
                    {t("incompatibleBadge")}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs leading-snug text-muted-foreground">
                {plugin.summary || "\u00a0"}
              </p>
              {hasMetaLine && (
                <div className="mt-0.5 flex items-center gap-x-1.5 overflow-hidden text-[11px] leading-snug whitespace-nowrap text-muted-foreground/75">
                  {plugin.author && <span className="truncate">{plugin.author}</span>}
                  {showVersionDelta && release && installed && (
                    <>
                      {plugin.author && <span>·</span>}
                      <span className="font-mono text-primary">
                        v{installed.version} → v{release.version}
                      </span>
                    </>
                  )}
                  {freshDateLabel && (
                    <>
                      {(plugin.author || showVersionDelta) && <span>·</span>}
                      <span>{freshDateLabel}</span>
                    </>
                  )}
                  {downloadCount > 0 && (
                    <>
                      {(plugin.author || showVersionDelta || freshDateLabel) && <span>·</span>}
                      <span
                        data-plugin-downloads={plugin.id}
                        className="inline-flex items-center gap-0.5"
                      >
                        <Download className="size-3 shrink-0" />
                        {formatDownloadCount(downloadCount, locale)}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          </button>
          <div className="shrink-0">{actionControl}</div>
        </div>
        {plugin.withdrawn && (
          <WithdrawnNotice
            withdrawn={plugin.withdrawn}
            message={t("withdrawnReasonPrefix", { reason: plugin.withdrawn.reason })}
            t={t}
            onOpenReplacement={onOpenPluginDetail}
            className="py-2"
            dataAttr={{ "data-market-withdrawn-notice": plugin.id }}
          />
        )}
      </div>
    )

    if (inGrid) {
      return (
        <div
          key={plugin.id}
          className={cn(
            "group rounded-2xl px-2.5 py-3 transition-colors hover:bg-muted/45",
            cardClassName
          )}
        >
          {body}
        </div>
      )
    }

    return <div key={plugin.id}>{body}</div>
  }

  const renderCollapsibleGroup = (options: {
    readonly groupId: string
    readonly title: string
    readonly plugins: readonly MarketplacePlugin[]
    readonly canFold: boolean
    readonly hideHeader?: boolean
    readonly headerAction?: ReactNode
    readonly dataAttr?: Record<string, string>
  }) => {
    const { groupId, title, plugins, canFold, hideHeader = false, headerAction, dataAttr } = options
    if (plugins.length === 0) return null
    const foldLimit = isMobile ? 3 : 4
    const isExpanded = expandedGroups.has(groupId)
    const shouldFold = canFold && plugins.length > foldLimit + 1
    const visiblePlugins = shouldFold && !isExpanded ? plugins.slice(0, foldLimit) : plugins
    const remainingCount = plugins.length - visiblePlugins.length

    const toggleLabel =
      shouldFold && !isExpanded
        ? t("marketExpandGroup", { count: remainingCount })
        : t("marketCollapseGroup")

    return (
      <section key={groupId} className="flex flex-col gap-2.5" {...dataAttr}>
        {!hideHeader && (
          <div className="flex items-baseline justify-between gap-2 border-t border-border/50 pt-4">
            <h2 className="text-[17px] leading-snug font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            {headerAction}
          </div>
        )}
        {isMobile ? (
          <div className="flex flex-col">
            <div className="divide-y divide-border/45">
              {visiblePlugins.map((plugin) => renderPluginContent(plugin, { inGrid: false }))}
            </div>
            {shouldFold && (
              <button
                type="button"
                data-market-group-toggle={groupId}
                onClick={() => toggleGroupExpanded(groupId)}
                className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-primary transition-colors active:bg-muted/50"
              >
                <span>{toggleLabel}</span>
                {isExpanded ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
              {visiblePlugins.map((plugin) => renderPluginContent(plugin, { inGrid: true }))}
            </div>
            {shouldFold && (
              <div className="flex justify-center pt-1">
                <Button
                  size="sm"
                  variant="ghost"
                  data-market-group-toggle={groupId}
                  onClick={() => toggleGroupExpanded(groupId)}
                  className="h-8 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
                >
                  <span>{toggleLabel}</span>
                  {isExpanded ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    )
  }

  const singleBundle = recommendedBundles.length === 1
  const allBundlesComplete =
    recommendedBundles.length > 0 &&
    recommendedBundles.every((bundle) => getBundleStats(bundle).complete)
  const showCollapsedBundles = allBundlesComplete && !bundlesExpanded

  const modalBundle = activeBundle ?? renderedBundle
  const modalBundleStats = modalBundle ? getBundleStats(modalBundle) : null

  const searchBar =
    market && compatiblePlugins.length > 0 && effectiveSearchOpen ? (
      <div className="flex items-center gap-2" data-market-search-bar="">
        <InputGroup className="h-9 flex-1 rounded-xl bg-card">
          <InputGroupAddon align="inline-start">
            <Search className="size-4" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                closeSearch()
              }
            }}
            placeholder={t("marketSearchPlaceholder")}
            aria-label={t("marketSearchPlaceholder")}
            data-market-search=""
          />
          {searchQuery.length > 0 && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={t("marketClearSearch")}
                data-market-search-clear=""
                onClick={() => setSearchQuery("")}
              >
                <X className="size-3.5" />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-market-search-cancel=""
          onClick={closeSearch}
          className="h-9 shrink-0 rounded-xl px-2.5 text-sm text-muted-foreground hover:text-foreground"
        >
          {t("marketSearchCancel")}
        </Button>
      </div>
    ) : null

  const bundlesSection = !isFiltering && recommendedBundles.length > 0 && (
    <>
      {showCollapsedBundles ? (
        <Card className="py-0" data-market-bundles="" data-market-bundles-collapsed="">
          <CardContent className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary/85 dark:bg-primary/14 dark:text-primary/90"
              >
                <Layers className="size-4" />
              </span>
              <span className="truncate text-sm font-medium text-foreground">
                {t("marketBundlesCompleted")}
              </span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              data-market-bundles-toggle=""
              onClick={() => setBundlesExpanded(true)}
              className="h-7 shrink-0 rounded-full px-2.5 text-xs text-muted-foreground"
            >
              {t("marketBundlesExpand")}
              <ChevronDown className="size-3.5" />
            </Button>
          </CardContent>
        </Card>
      ) : (
        <section className="flex flex-col gap-3" data-market-bundles="">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[17px] leading-snug font-semibold tracking-tight text-foreground">
              {t("recommendedBundles")}
            </h2>
            {allBundlesComplete && (
              <button
                type="button"
                data-market-bundles-toggle=""
                onClick={() => setBundlesExpanded(false)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {t("marketBundlesCollapse")}
                <ChevronUp className="size-3.5" />
              </button>
            )}
          </div>
          <div
            data-swipe-ignore={singleBundle ? undefined : ""}
            className={
              singleBundle
                ? "block"
                : "-mx-1 flex touch-auto snap-x snap-mandatory [scrollbar-width:none] gap-3 overflow-x-auto px-1 py-0.5 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:py-0 [&::-webkit-scrollbar]:hidden"
            }
          >
            {recommendedBundles.map((bundle) => {
              const { enabledCount, totalCount, complete, names } = getBundleStats(bundle)
              return (
                <Card
                  key={bundle.id}
                  data-market-bundle={bundle.id}
                  className={cn(
                    "rounded-2xl border-border/60 bg-card/75 py-0 shadow-none",
                    singleBundle
                      ? "w-full"
                      : "max-w-[300px] min-w-[260px] shrink-0 snap-start md:max-w-none md:min-w-0"
                  )}
                >
                  <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                    <button
                      type="button"
                      data-market-bundle-detail={bundle.id}
                      onClick={() => setActiveBundle(bundle)}
                      className="group flex w-full cursor-pointer items-start gap-3 text-left transition-opacity hover:opacity-85"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary dark:bg-primary/16"
                      >
                        <Layers className="size-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-medium text-foreground">
                            {bundle.name}
                          </span>
                          <Badge
                            variant="secondary"
                            className="h-5 shrink-0 rounded-full px-1.5 text-[10px] font-normal"
                          >
                            {t("bundlePluginCount", { count: totalCount })}
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {names}
                        </p>
                      </div>
                      <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5" />
                    </button>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">
                        {t("bundleEnabledProgress", {
                          enabled: enabledCount,
                          total: totalCount,
                        })}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={complete || locked}
                        onClick={() => onEnableBundle(bundle)}
                        className={cn(
                          "h-7.5 rounded-full px-3.5 text-xs font-medium shadow-none",
                          complete
                            ? "bg-muted/70 text-muted-foreground hover:bg-muted/70"
                            : "bg-primary/12 text-primary hover:bg-primary/20 hover:text-primary dark:bg-primary/16 dark:hover:bg-primary/24"
                        )}
                      >
                        {busyId === bundle.id && <Spinner data-icon="inline-start" />}
                        {t(
                          busyId === bundle.id
                            ? "bundleWorking"
                            : complete
                              ? "bundleComplete"
                              : "enableBundle"
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>
      )}
    </>
  )

  const activeCategoryHeading =
    effectiveCategory === "all"
      ? t("marketBrowseAllPlugins")
      : resolveCategoryLabel(effectiveCategory, locale, categories)

  const categoryResultsContent = (
    <>
      {market && compatiblePlugins.length > 0 && filteredGroups.length === 0 && (
        <Empty data-market-empty-filter="">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Search />
            </EmptyMedia>
            <EmptyTitle>{t("marketNoMatches")}</EmptyTitle>
            <EmptyDescription>{t("marketNoMatchesDesc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="outline" onClick={resetFilters}>
              {t("marketResetFilters")}
            </Button>
          </EmptyContent>
        </Empty>
      )}

      {((mode === "categories" && !isCategoryDirectory) || isFiltering) &&
        filteredGroups.map((group) =>
          renderCollapsibleGroup({
            groupId: group.id,
            title: resolveCategoryLabel(group.id, locale, categories),
            plugins: group.plugins,
            canFold: mode === "categories" && effectiveCategory === "all" && !isFiltering,
            hideHeader:
              mode === "categories" &&
              !normalizedQuery &&
              effectiveCategory !== "all" &&
              filteredGroups.length === 1,
            dataAttr: { "data-market-group": group.id },
          })
        )}
    </>
  )

  return (
    <div className="flex flex-col gap-5">
      {market && compatiblePlugins.length > 0 && searchBar}

      {marketOffline && (
        <p className="rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
          {t("staleMarket")}
        </p>
      )}
      {marketError && <p className="text-sm text-destructive">{marketError}</p>}
      {!market && !marketError && <Skeleton className="h-28 w-full rounded-2xl" />}

      {mode === "discover" && !isFiltering && availableUpdatesCount > 0 && onSwitchToInstalled && (
        <div
          data-market-updates-banner=""
          className="flex items-center justify-between gap-3 rounded-2xl bg-primary/10 px-4 py-2.5 text-xs dark:bg-primary/14"
        >
          <span className="font-medium text-primary">
            {t("marketUpdatesAvailable", { count: availableUpdatesCount })}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={onSwitchToInstalled}
            className="h-7 shrink-0 rounded-full px-2.5 text-xs text-primary hover:bg-primary/12 hover:text-primary"
          >
            {t("marketViewUpdates")}
            <ArrowRight className="size-3.5" />
          </Button>
        </div>
      )}

      {mode === "discover" && !isFiltering && activeFeaturedItems.length > 0 && (
        <FeaturedSpotlightSection
          items={activeFeaturedItems}
          locale={locale}
          appVersion={appVersion}
          platform={platform}
          nativeCapabilities={nativeCapabilities}
          installedById={installedById}
          installing={installing}
          busyId={busyId}
          locked={locked}
          t={t}
          renderIcon={(plugin) => {
            const category = pluginCategory(plugin, categories)
            const categoryIconName = resolveCategoryIconName(category, categories)
            return <PluginIcon icon={plugin.icon} category={category} iconName={categoryIconName} />
          }}
          onOpenPluginDetail={onOpenPluginDetail}
          onInstallRelease={onInstallRelease}
        />
      )}

      {mode === "discover" && bundlesSection}

      {market && compatiblePlugins.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Store />
            </EmptyMedia>
            <EmptyTitle>{t("noMarket")}</EmptyTitle>
            <EmptyDescription>{t("noMarketDesc")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {mode === "discover" && !isFiltering && market && compatiblePlugins.length > 0 && (
        <>
          {recentPlugins.length > 0 && (
            <section className="flex flex-col gap-2" data-market-recent="">
              <div className="flex items-baseline justify-between gap-2 pt-1">
                <h2 className="text-[17px] leading-snug font-semibold tracking-tight text-foreground">
                  {t("marketDiscoverRecent")}
                </h2>
                {onOpenCategories && (
                  <button
                    type="button"
                    onClick={() => onOpenCategories("all")}
                    className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-primary hover:opacity-80"
                  >
                    {t("marketBrowseAll")}
                    <ChevronRight className="size-3.5" />
                  </button>
                )}
              </div>
              {isMobile ? (
                <div
                  data-swipe-ignore=""
                  className="-mx-1 flex touch-auto snap-x snap-mandatory [scrollbar-width:none] gap-4 overflow-x-auto px-1 [&::-webkit-scrollbar]:hidden"
                >
                  {recentPluginColumns.map((column, colIdx) => (
                    <div
                      key={column[0]?.id ?? colIdx}
                      className={cn(
                        "flex shrink-0 snap-start flex-col divide-y divide-border/45",
                        recentPluginColumns.length > 1 ? "w-[88%] max-w-[340px]" : "w-full"
                      )}
                    >
                      {column.map((plugin) =>
                        renderPluginContent(plugin, {
                          inGrid: false,
                          showFreshTag: true,
                        })
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
                  {recentPlugins.map((plugin) =>
                    renderPluginContent(plugin, {
                      inGrid: true,
                      showFreshTag: true,
                    })
                  )}
                </div>
              )}
            </section>
          )}

          {renderCollapsibleGroup({
            groupId: "discover-appearance",
            title: t("marketDiscoverAppearance"),
            plugins: discoverAppearancePlugins,
            canFold: true,
            dataAttr: { "data-market-discover-appearance": "" },
            headerAction: onOpenCategories ? (
              <button
                type="button"
                onClick={() => onOpenCategories("appearance")}
                className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-primary hover:opacity-80"
              >
                {t("marketBrowseAll")}
                <ChevronRight className="size-3.5" />
              </button>
            ) : undefined,
          })}

          {renderCollapsibleGroup({
            groupId: "discover-explore",
            title: t("marketDiscoverExplore"),
            plugins: discoverExplorePlugins,
            canFold: true,
            dataAttr: { "data-market-discover-explore": "" },
            headerAction: onOpenCategories ? (
              <button
                type="button"
                onClick={() => onOpenCategories("all")}
                className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-primary hover:opacity-80"
              >
                {t("marketBrowseAll")}
                <ChevronRight className="size-3.5" />
              </button>
            ) : undefined,
          })}
        </>
      )}

      {mode === "categories" && market && compatiblePlugins.length > 0 ? (
        <div
          key={isCategoryDirectory ? "directory" : `cat:${effectiveCategory}`}
          data-plugin-tab-transition={
            categoryTransition === "none" ? undefined : categoryTransition
          }
          className="flex flex-col gap-5"
        >
          {isCategoryDirectory ? (
            <CategoryCardsGrid
              items={categoryCardItems}
              onSelectCategory={(catId) => {
                performHaptic("segmentTick")
                updateSelectedCategory(catId as PluginCategory | "all")
              }}
            />
          ) : (
            <>
              <div data-market-toolbar="" className="flex items-center justify-between gap-2">
                <nav
                  aria-label={t("marketBackToCategories")}
                  className="flex min-w-0 items-center gap-1.5"
                >
                  {canReturnToDirectory && (
                    <>
                      <button
                        type="button"
                        data-market-category-back=""
                        onClick={returnToDirectory}
                        className="shrink-0 cursor-pointer rounded-md px-1 py-0.5 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {t("marketBackToCategories")}
                      </button>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground/50"
                      />
                    </>
                  )}
                  {!normalizedQuery && (
                    <h2 className="truncate text-[17px] leading-snug font-semibold tracking-tight text-foreground">
                      {activeCategoryHeading}
                    </h2>
                  )}
                </nav>
                <div className="flex shrink-0 items-center gap-1.5">
                  {renderToolbarSlot?.(marketToolbarOwner)}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-market-filter-trigger=""
                    onClick={() => setFilterModalOpen(true)}
                    className={cn(
                      "h-8 gap-1.5 rounded-full px-3 text-xs font-medium shadow-none",
                      activeFilterCount > 0 &&
                        "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary dark:bg-primary/16"
                    )}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    <span>{t("marketFilterShort")}</span>
                    {activeFilterCount > 0 && (
                      <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                </div>
              </div>
              {renderMarketViewSlot
                ? renderMarketViewSlot(marketViewOwner, categoryResultsContent)
                : categoryResultsContent}
            </>
          )}
        </div>
      ) : (
        categoryResultsContent
      )}

      <ResponsiveModal open={filterModalOpen} onOpenChange={setFilterModalOpen}>
        <ResponsiveModalContent className="sm:max-w-md" data-market-filter-modal="">
          <ResponsiveModalHeader>
            <ResponsiveModalTitle>{t("marketFilterTrigger")}</ResponsiveModalTitle>
            <ResponsiveModalDescription className="sr-only">
              {t("marketFilterTrigger")}
            </ResponsiveModalDescription>
          </ResponsiveModalHeader>
          <ResponsiveModalBody className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {t("marketSortLabel")}
              </span>
              <div className="flex flex-wrap gap-2">
                {sortSelectItems.map((item) => {
                  const active = effectiveSortMode === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      data-market-sort-option={item.value}
                      aria-pressed={active}
                      onClick={() => {
                        performHaptic("segmentTick")
                        setSortMode(item.value as MarketSortMode)
                      }}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-xs font-medium transition-colors",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/70 text-foreground hover:bg-muted"
                      )}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {t("marketFilterSection")}
              </span>
              <GroupedList inset="edge">
                <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
                  <span className="text-[15px] text-foreground md:text-sm">
                    {t("marketHideInstalled")}
                  </span>
                  <Switch
                    data-market-hide-installed=""
                    checked={hideInstalled}
                    onCheckedChange={(checked) => {
                      onResetPinnedInstalled?.()
                      setHideInstalled(checked)
                    }}
                  />
                </label>
                {hasOtherFormFactorPlugins && (
                  <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
                    <span className="text-[15px] text-foreground md:text-sm">
                      {t("marketCurrentDeviceOnly")}
                    </span>
                    <Switch
                      data-market-current-device=""
                      checked={effectiveOnlyCurrentFormFactor}
                      onCheckedChange={(checked) => {
                        onResetPinnedInstalled?.()
                        setOnlyCurrentFormFactor(checked)
                      }}
                    />
                  </label>
                )}
                {hasIncompatiblePlugins && (
                  <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
                    <span className="text-[15px] text-foreground md:text-sm">
                      {t("marketShowIncompatible")}
                    </span>
                    <Switch
                      data-market-show-incompatible=""
                      checked={effectiveShowIncompatible}
                      onCheckedChange={(checked) => {
                        onResetPinnedInstalled?.()
                        setShowIncompatible(checked)
                      }}
                    />
                  </label>
                )}
              </GroupedList>
            </div>
          </ResponsiveModalBody>
          <ResponsiveModalFooter>
            {activeFilterCount > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setHideInstalled(false)
                  setOnlyCurrentFormFactor(false)
                  setShowIncompatible(false)
                  setSortMode("recommended")
                  onResetPinnedInstalled?.()
                }}
              >
                {t("marketResetFilters")}
              </Button>
            )}
            <Button onClick={() => setFilterModalOpen(false)}>{t("marketFilterDone")}</Button>
          </ResponsiveModalFooter>
        </ResponsiveModalContent>
      </ResponsiveModal>

      <ResponsiveModal
        open={activeBundle !== null}
        onOpenChange={(open) => {
          if (!open) setActiveBundle(null)
        }}
      >
        {modalBundle && modalBundleStats && (
          <ResponsiveModalContent className="sm:max-w-md" data-market-bundle-modal={modalBundle.id}>
            <ResponsiveModalHeader>
              <ResponsiveModalTitle>{modalBundle.name}</ResponsiveModalTitle>
              <ResponsiveModalDescription>
                {t("bundleDetailDesc", { count: modalBundleStats.totalCount })}
              </ResponsiveModalDescription>
            </ResponsiveModalHeader>
            <ResponsiveModalBody>
              <GroupedList inset="icon">
                {modalBundle.pluginIds.map((pluginId) => {
                  const installed = installedById.get(pluginId)
                  const marketPlugin = marketById.get(pluginId)
                  const name = installed?.name ?? marketPlugin?.name ?? pluginId
                  const summary = marketPlugin?.summary
                  const category = marketPlugin
                    ? pluginCategory(marketPlugin, categories)
                    : "general"
                  const categoryIconName = resolveCategoryIconName(category, categories)
                  const statusLabel = installed
                    ? t(STATUS_KEYS[installed.status] ?? "disabled")
                    : t("bundlePluginNotInstalled")
                  const isActive =
                    installed?.status === "active" || installed?.status === "starting"

                  return (
                    <button
                      key={pluginId}
                      type="button"
                      data-bundle-plugin-item={pluginId}
                      onClick={() => {
                        setActiveBundle(null)
                        onOpenPluginDetail?.(pluginId)
                      }}
                      className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
                    >
                      <PluginIcon
                        icon={marketPlugin?.icon}
                        category={category}
                        iconName={categoryIconName}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-medium text-foreground">
                            {name}
                          </span>
                          <Badge
                            variant={isActive ? "secondary" : "outline"}
                            className="h-4.5 shrink-0 rounded-full px-1.5 text-[10px] font-normal"
                          >
                            {statusLabel}
                          </Badge>
                        </div>
                        {summary && (
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {summary}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
                    </button>
                  )
                })}
              </GroupedList>
            </ResponsiveModalBody>
            <ResponsiveModalFooter>
              <Button
                disabled={modalBundleStats.complete || locked}
                onClick={() => onEnableBundle(modalBundle)}
              >
                {busyId === modalBundle.id && <Spinner data-icon="inline-start" />}
                {t(
                  busyId === modalBundle.id
                    ? "bundleWorking"
                    : modalBundleStats.complete
                      ? "bundleComplete"
                      : "enableBundle"
                )}
              </Button>
            </ResponsiveModalFooter>
          </ResponsiveModalContent>
        )}
      </ResponsiveModal>
    </div>
  )
}
