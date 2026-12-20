import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type TouchEvent,
} from "react"
import { ChevronDown, ChevronRight, Puzzle, Settings } from "lucide-react"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  cn,
  GroupedList,
  GroupedListIcon,
  handleSpaClick,
  SettingsSection,
  useHaptics,
} from "@orahako/ui-primitives"
import type {
  DerivedComponentProps,
  ObservableSource,
  PluginIcon,
  PluginLocale,
  PluginNavigationGroupLayout,
  PluginUIServiceSnapshot,
  PluginUpdatesSnapshot,
  SlotComponent,
} from "@orahako/sdk"
import "../slots-declare"
import type { ProfileDictionary } from "../dictionary"
import type { ProfileStoreInstance } from "../store"

export const mePageChildren = {
  "profile.header": { kind: "single" },
  "profile.accountActions": { kind: "list" },
} as const

export interface ProfileNavItem {
  readonly id: string
  readonly href: string
  readonly label: string
  readonly icon: PluginIcon
  readonly badgeText?: string
  readonly showDot?: boolean
  readonly onNavigate: () => void
}

export interface ProfileNavGroup {
  readonly group: string
  readonly title: string
  readonly layout: PluginNavigationGroupLayout
  readonly items: readonly ProfileNavItem[]
}

export interface MePageInject {
  readonly hooks: {
    readonly avatarUrl: ObservableSource<string | null>
    readonly navRevision: ObservableSource<number>
    readonly uiSnapshot: ObservableSource<PluginUIServiceSnapshot>
    readonly pluginUpdates: ObservableSource<PluginUpdatesSnapshot>
  }
  readonly appVersion: string
  readonly appBuild: string
  readonly getFeatureGroups: (locale: PluginLocale) => readonly ProfileNavGroup[]
  readonly hasPluginsPage: () => boolean
  readonly avatarHref: string
  readonly navigateToAvatar: () => void
  readonly settingsHref: string
  readonly navigateToSettings: () => void
  readonly pluginsHref: string
  readonly navigateToPlugins: () => void
  readonly aboutHref: string
  readonly navigateToAbout: () => void
}

export type MePageProps = DerivedComponentProps<
  Record<string, never>,
  ProfileDictionary,
  typeof mePageChildren,
  ProfileStoreInstance,
  MePageInject
>

const LONG_PRESS_MS = 450
const LONG_PRESS_MOVE_TOLERANCE_PX = 8
const PIN_FLASH_MS = 1_150

const PIN_FLASH_STYLE = `
@keyframes orahako-me-pin-flash {
  0% {
    opacity: 0;
    transform: translateY(2px) scale(0.94);
  }
  16% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  72% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translateY(-1px) scale(0.97);
  }
}
[data-me-pin-flash] {
  animation: orahako-me-pin-flash ${PIN_FLASH_MS}ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@media (prefers-reduced-motion: reduce) {
  [data-me-pin-flash] {
    animation: none;
    opacity: 1;
    transform: none;
  }
}
`.trim()

function PinnableNavAnchor({
  item,
  onTogglePin,
  className,
  dataAttr,
  children,
}: {
  readonly item: ProfileNavItem
  readonly onTogglePin?: (item: ProfileNavItem) => void
  readonly className: string
  readonly dataAttr?: Record<string, string>
  readonly children: ReactNode
}) {
  const performHaptic = useHaptics()
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startPointRef = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const suppressNextClickRef = useRef(false)
  const pendingTouchToggleRef = useRef(false)
  const lastTouchLongPressAtRef = useRef(0)
  const [longPressArmed, setLongPressArmed] = useState(false)

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    startPointRef.current = null
  }

  useEffect(() => clearTimer, [])

  const handleTouchStart = (event: TouchEvent<HTMLAnchorElement>) => {
    if (!onTogglePin) return
    clearTimer()
    pendingTouchToggleRef.current = false
    setLongPressArmed(false)
    const touch = event.touches[0]
    if (touch) {
      startPointRef.current = { x: touch.clientX, y: touch.clientY }
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      suppressNextClickRef.current = true
      pendingTouchToggleRef.current = true
      lastTouchLongPressAtRef.current = Date.now()
      setLongPressArmed(true)
      performHaptic("longPress")
    }, LONG_PRESS_MS)
  }

  const handleTouchMove = (event: TouchEvent<HTMLAnchorElement>) => {
    const start = startPointRef.current
    const touch = event.touches[0]
    if (!start || !touch) return
    const dx = Math.abs(touch.clientX - start.x)
    const dy = Math.abs(touch.clientY - start.y)
    if (dx > LONG_PRESS_MOVE_TOLERANCE_PX || dy > LONG_PRESS_MOVE_TOLERANCE_PX) {
      clearTimer()
    }
  }

  const handleTouchEnd = () => {
    clearTimer()
    setLongPressArmed(false)
    if (pendingTouchToggleRef.current) {
      pendingTouchToggleRef.current = false
      onTogglePin?.(item)
    }
  }

  const handleTouchCancel = () => {
    clearTimer()
    setLongPressArmed(false)
    if (pendingTouchToggleRef.current) {
      pendingTouchToggleRef.current = false
      onTogglePin?.(item)
    }
  }

  const handleContextMenu = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onTogglePin) return
    event.preventDefault()
    clearTimer()
    // Android WebView fires `contextmenu` right after our 450ms touch long-press.
    // Prevent the native link menu without double-toggling the pin state.
    if (pendingTouchToggleRef.current || Date.now() - lastTouchLongPressAtRef.current < 800) {
      return
    }
    performHaptic("longPress")
    onTogglePin(item)
  }

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false
      event.preventDefault()
      return
    }
    handleSpaClick(event, item.onNavigate)
  }

  return (
    <a
      href={item.href}
      draggable={false}
      onClick={handleClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onContextMenu={handleContextMenu}
      className={cn(
        "transition-transform duration-150 [-webkit-touch-callout:none]",
        longPressArmed && "scale-[0.985] bg-primary/[0.06]",
        className
      )}
      {...dataAttr}
    >
      {children}
    </a>
  )
}

interface PinFlashState {
  readonly id: string
  readonly label: string
  readonly seq: number
}

function LinkCard({
  items,
  onTogglePin,
  pinFlash,
}: {
  readonly items: readonly ProfileNavItem[]
  readonly onTogglePin?: (item: ProfileNavItem) => void
  readonly pinFlash?: PinFlashState | null
}) {
  return (
    <GroupedList inset="icon">
      {items.map((item) => {
        const Icon = item.icon
        const flashLabel = pinFlash?.id === item.id ? pinFlash.label : null
        return (
          <PinnableNavAnchor
            key={item.id}
            item={item}
            onTogglePin={onTogglePin}
            dataAttr={{ "data-me-nav-item": item.id }}
            className="flex items-center gap-3 px-4 py-3 transition-colors select-none active:bg-muted/60"
          >
            <GroupedListIcon>
              <Icon className="size-4" />
            </GroupedListIcon>
            <span className="flex-1 text-[15px]">{item.label}</span>
            {item.badgeText && (
              <span
                data-me-nav-badge={item.id}
                className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary"
              >
                {item.showDot && <span aria-hidden className="size-1.5 rounded-full bg-primary" />}
                {item.badgeText}
              </span>
            )}
            {flashLabel && pinFlash && (
              <span
                key={pinFlash.seq}
                data-me-pin-flash=""
                className="shrink-0 text-[11px] font-medium text-primary/85"
              >
                {flashLabel}
              </span>
            )}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
          </PinnableNavAnchor>
        )
      })}
    </GroupedList>
  )
}

function CompactTileGrid({
  items,
  onTogglePin,
  pinFlash,
  dataAttr,
}: {
  readonly items: readonly ProfileNavItem[]
  readonly onTogglePin?: (item: ProfileNavItem) => void
  readonly pinFlash?: PinFlashState | null
  readonly dataAttr?: string
}) {
  return (
    <div
      className={cn("grid gap-2.5", items.length === 1 ? "grid-cols-1" : "grid-cols-2")}
      {...(dataAttr ? { [dataAttr]: "" } : {})}
    >
      {items.map((item) => {
        const Icon = item.icon
        const flashLabel = pinFlash?.id === item.id ? pinFlash.label : null
        return (
          <PinnableNavAnchor
            key={item.id}
            item={item}
            onTogglePin={onTogglePin}
            dataAttr={{ "data-me-nav-item": item.id }}
            className="flex min-w-0 items-center gap-2.5 rounded-2xl bg-card px-3.5 py-3 shadow-[0_1px_2px_oklch(0_0_0/0.04)] ring-1 ring-foreground/[0.05] transition-colors select-none active:bg-muted/60 md:hover:bg-muted/40"
          >
            <GroupedListIcon>
              <Icon className="size-4" />
            </GroupedListIcon>
            <span className="min-w-0 flex-1 truncate text-[15px]">{item.label}</span>
            {flashLabel && pinFlash && (
              <span
                key={pinFlash.seq}
                data-me-pin-flash=""
                className="shrink-0 text-[11px] font-medium text-primary/85"
              >
                {flashLabel}
              </span>
            )}
          </PinnableNavAnchor>
        )
      })}
    </div>
  )
}

export interface MeHeaderActionsInject {
  readonly hooks: {
    readonly navRevision: ObservableSource<number>
    readonly pluginUpdates: ObservableSource<PluginUpdatesSnapshot>
  }
  readonly hasPluginsPage: () => boolean
  readonly pluginsHref: string
  readonly navigateToPlugins: () => void
  readonly settingsHref: string
  readonly navigateToSettings: () => void
}

export type MeHeaderActionsProps = DerivedComponentProps<
  Record<string, never>,
  ProfileDictionary,
  undefined,
  undefined,
  MeHeaderActionsInject
>

export const MeHeaderActions: SlotComponent<MeHeaderActionsProps> = (props) => {
  const { t } = props
  const navRevision = props.useNavRevision()
  const pluginUpdates = props.usePluginUpdates()
  void navRevision
  const showPlugins = props.hasPluginsPage()
  const hasPluginUpdates = pluginUpdates.count > 0

  return (
    <div className="flex items-center gap-0.5 md:hidden" data-me-header-actions="">
      {showPlugins && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          asChild
          aria-label={t("me.plugins")}
          title={t("me.plugins")}
        >
          <a
            href={props.pluginsHref}
            onClick={(event) => handleSpaClick(event, props.navigateToPlugins)}
            className="relative"
          >
            <Puzzle className="size-4" />
            {hasPluginUpdates && (
              <span
                aria-hidden
                data-me-header-updates-dot=""
                className="pointer-events-none absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-background"
              />
            )}
          </a>
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        asChild
        aria-label={t("me.settings")}
        title={t("me.settings")}
      >
        <a
          href={props.settingsHref}
          onClick={(event) => handleSpaClick(event, props.navigateToSettings)}
        >
          <Settings className="size-4" />
        </a>
      </Button>
    </div>
  )
}

export const MePage: SlotComponent<MePageProps> = (props) => {
  const { t, locale, renderSlot, useStore, actions } = props
  const avatarUrl = props.useAvatarUrl()
  const navRevision = props.useNavRevision()
  const uiSnapshot = props.useUiSnapshot()
  const pluginUpdates = props.usePluginUpdates()
  void navRevision
  void uiSnapshot

  const customDisplayName = useStore((s) => s.displayName)
  const collapsedGroups = useStore((s) => s.collapsedGroups)
  const pinnedNavIds = useStore((s) => s.pinnedNavIds)
  const displayName = customDisplayName || t("me.defaultUser")
  const initials = (customDisplayName || "U").slice(-2)

  const featureGroups = props.getFeatureGroups(locale)
  const showPluginsItem = props.hasPluginsPage()
  const accountActionsNode = renderSlot("profile.accountActions")

  const navItemById = new Map<string, ProfileNavItem>()
  for (const group of featureGroups) {
    for (const item of group.items) {
      navItemById.set(item.id, item)
    }
  }
  const pinnedSet = new Set(pinnedNavIds)
  const pinnedItems = pinnedNavIds
    .map((id) => navItemById.get(id))
    .filter((item): item is ProfileNavItem => item !== undefined)

  const [pinFlash, setPinFlash] = useState<PinFlashState | null>(null)
  const pinFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pinFlashSeqRef = useRef(0)

  useEffect(() => {
    return () => {
      if (pinFlashTimerRef.current !== null) {
        clearTimeout(pinFlashTimerRef.current)
        pinFlashTimerRef.current = null
      }
    }
  }, [])

  const handleTogglePin = (item: ProfileNavItem) => {
    const willPin = !pinnedSet.has(item.id)
    actions.togglePinnedNav(item.id)
    if (pinFlashTimerRef.current !== null) {
      clearTimeout(pinFlashTimerRef.current)
    }
    pinFlashSeqRef.current += 1
    setPinFlash({
      id: item.id,
      label: willPin ? t("me.pinnedHint") : t("me.unpinnedHint"),
      seq: pinFlashSeqRef.current,
    })
    pinFlashTimerRef.current = setTimeout(() => {
      pinFlashTimerRef.current = null
      setPinFlash(null)
    }, PIN_FLASH_MS)
  }

  const preferenceItems: ProfileNavItem[] = [
    {
      id: "settings",
      href: props.settingsHref,
      label: t("me.settings"),
      icon: Settings,
      onNavigate: props.navigateToSettings,
    },
    ...(showPluginsItem
      ? [
          {
            id: "plugins",
            href: props.pluginsHref,
            label: t("me.plugins"),
            icon: Puzzle,
            ...(pluginUpdates.count > 0
              ? {
                  showDot: true,
                  badgeText: t("me.pluginUpdatesCount", { count: pluginUpdates.count }),
                }
              : {}),
            onNavigate: props.navigateToPlugins,
          },
        ]
      : []),
  ]

  const defaultHeader = (
    <a
      href={props.avatarHref}
      onClick={(event) => handleSpaClick(event, props.navigateToAvatar)}
      className="flex items-center gap-4 rounded-2xl px-1 py-2 transition-colors active:bg-foreground/[0.04] md:bg-card md:px-5 md:py-5 md:shadow-[0_1px_2px_oklch(0_0_0/0.04)] md:ring-1 md:ring-foreground/[0.05] md:hover:bg-muted/40"
      data-profile-default-header=""
    >
      <Avatar className="size-15 shrink-0 shadow-xs ring-2 ring-background">
        {avatarUrl && <AvatarImage src={avatarUrl} alt="avatar" />}
        <AvatarFallback className="text-lg font-medium">{initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-xl font-bold tracking-tight">{displayName}</span>
        <span className="truncate text-xs text-muted-foreground">
          {t("me.customizeAvatarDesc")}
        </span>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground/70" />
    </a>
  )

  return (
    <div className="flex flex-col gap-5" data-page="me">
      {pinFlash && <style data-me-pin-flash-style="">{PIN_FLASH_STYLE}</style>}
      {renderSlot("profile.header", {}, { fallback: defaultHeader })}

      {pinnedItems.length > 0 && (
        <div
          data-me-pinned-bar=""
          className="-mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-1 py-0.5 [&::-webkit-scrollbar]:hidden"
        >
          {pinnedItems.map((item) => {
            const Icon = item.icon
            return (
              <PinnableNavAnchor
                key={item.id}
                item={item}
                onTogglePin={handleTogglePin}
                dataAttr={{ "data-me-pinned-chip": item.id }}
                className="inline-flex shrink-0 animate-in items-center gap-2 rounded-full bg-card px-3 py-2 text-[14px] text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.04)] ring-1 ring-foreground/[0.06] transition-colors duration-200 select-none zoom-in-95 fade-in active:bg-muted/60 md:hover:bg-muted/40"
              >
                <Icon className="size-4 shrink-0 text-primary/85" />
                <span className="max-w-32 truncate">{item.label}</span>
              </PinnableNavAnchor>
            )
          })}
        </div>
      )}

      {featureGroups.map((group) => {
        const collapsed = Boolean(collapsedGroups[group.group])
        return (
          <section
            key={group.group}
            className="flex flex-col gap-2"
            data-me-group={group.group}
            data-me-group-layout={group.layout}
            data-me-group-collapsed={collapsed ? "" : undefined}
          >
            <button
              type="button"
              data-me-group-toggle={group.group}
              aria-expanded={!collapsed}
              aria-label={collapsed ? t("me.expandGroup") : t("me.collapseGroup")}
              onClick={() => actions.toggleGroupCollapsed(group.group)}
              className="flex items-center justify-between gap-2 px-1 text-left text-xs font-medium tracking-wider text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="truncate">{group.title}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground/75 tabular-nums">
                {collapsed && <span>{t("me.groupItemCount", { count: group.items.length })}</span>}
                <ChevronDown
                  className={cn(
                    "size-3.5 transition-transform duration-200",
                    collapsed && "-rotate-90"
                  )}
                />
              </span>
            </button>
            {!collapsed &&
              (group.layout === "grid" ? (
                <CompactTileGrid
                  items={group.items}
                  onTogglePin={handleTogglePin}
                  pinFlash={pinFlash}
                />
              ) : (
                <LinkCard items={group.items} onTogglePin={handleTogglePin} pinFlash={pinFlash} />
              ))}
          </section>
        )
      })}

      <SettingsSection title={t("me.sectionPreferences")}>
        <LinkCard items={preferenceItems} />
      </SettingsSection>

      {accountActionsNode !== null && (
        <SettingsSection title={t("me.sectionAccount")}>
          <GroupedList inset="edge" contentClassName="px-4 py-1">
            {accountActionsNode}
          </GroupedList>
        </SettingsSection>
      )}

      <div className="flex items-center justify-between px-1 pt-2 text-sm">
        <a
          href={props.aboutHref}
          onClick={(event) => handleSpaClick(event, props.navigateToAbout)}
          className="relative text-primary underline underline-offset-2"
        >
          {t("about.title")}
        </a>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            v{props.appVersion} · {props.appBuild}
          </span>
        </div>
      </div>
    </div>
  )
}
