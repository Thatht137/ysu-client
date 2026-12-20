import { createElement } from "react"
import { User } from "lucide-react"
import {
  definePlugin,
  PLUGIN_API_VERSION,
  pluginPageHref,
  resolveContributionText,
  resolveNavigationGroups,
  type ObservableSource,
  type PluginAppNavigationDefinition,
  type PluginLocale,
  type PluginManifest,
  type PluginNavigationContribution,
  type PluginUpdatesSnapshot,
} from "@orahako/sdk"
import "./slots-declare"
import { AppearanceAvatarRow } from "./appearance-avatar-row"
import { AvatarMediaController, isRenderableMediaUrl } from "./avatar-media"
import { profileDictionary } from "./dictionary"
import {
  AboutPage,
  aboutPageChildren,
  DEBUG_TAP_THRESHOLD,
  DEBUG_TAP_WINDOW_MS,
} from "./pages/about-page"
import {
  AcknowledgmentsPage,
  type OssNoticePackage,
  type OssNoticeText,
  type OssNoticesDocument,
} from "./pages/acknowledgments-page"
import { AvatarPage } from "./pages/avatar-page"
import { DebugPage, debugPageChildren, type RuntimeDiagnosticsSnapshot } from "./pages/debug-page"
import { MeHeaderActions, MePage, mePageChildren, type ProfileNavGroup } from "./pages/me-page"
import { SidebarProfileFooter } from "./sidebar-footer"
import { profileStore, type ProfileStoreState } from "./store"

export {
  AvatarMediaController,
  DEBUG_TAP_THRESHOLD,
  DEBUG_TAP_WINDOW_MS,
  isRenderableMediaUrl,
  profileDictionary,
  profileStore,
  type ProfileStoreState,
  type RuntimeDiagnosticsSnapshot,
}

export type { PluginProfileService } from "./contract"

export const PROFILE_PLUGIN_ID = "orahako.profile"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isOssNoticeText(value: unknown): value is OssNoticeText {
  return isRecord(value) && typeof value.name === "string" && typeof value.text === "string"
}

function isOssNoticePackage(value: unknown): value is OssNoticePackage {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.version === "string" &&
    typeof value.license === "string" &&
    (value.url === undefined || typeof value.url === "string") &&
    (value.author === undefined || typeof value.author === "string") &&
    Array.isArray(value.texts) &&
    value.texts.every(isOssNoticeText)
  )
}

function isOssNoticesDocument(value: unknown): value is OssNoticesDocument {
  return (
    isRecord(value) &&
    typeof value.generatedAt === "string" &&
    Array.isArray(value.packages) &&
    value.packages.every(isOssNoticePackage)
  )
}

async function loadOssNotices(): Promise<OssNoticesDocument | null> {
  const basePath = (process.env.NEXT_PUBLIC_APP_BASE_PATH ?? "").replace(/\/+$/, "")
  const response = await fetch(`${basePath}/generated/oss-notices.json`, {
    headers: { Accept: "application/json" },
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Open source notices request failed (${response.status})`)
  const document: unknown = await response.json()
  if (!isOssNoticesDocument(document)) throw new Error("Invalid open source notices data")
  return document
}

export interface ProfilePluginConfig {
  readonly appName?: string
  readonly appNameEn?: string
  readonly appVersion?: string
  readonly appBuild?: string
  readonly repoUrl?: string
  readonly repoLabel?: string
  readonly license?: string
  readonly copyright?: string
  readonly iconUrl?: string
  readonly [key: string]: unknown
}

export const manifest: PluginManifest = {
  id: PROFILE_PLUGIN_ID,
  name: "个人中心",
  version: "1.0.0",
  apiVersion: PLUGIN_API_VERSION,
  kind: "feature",
  entry: "index.js",
  providerIndependent: true,
  required: true,
  blobQuotaMB: 16,
  provides: ["profile"],
  inject: ["ui", "slots", "router", "navigation", "i18n", "storage", "native"],
}

type AppNavigationEntry = PluginNavigationContribution & PluginAppNavigationDefinition

const STATIC_PLUGIN_UPDATES_SNAPSHOT: PluginUpdatesSnapshot = {
  updates: [],
  count: 0,
  checking: false,
  lastCheckedAt: 0,
}

const STATIC_PLUGIN_UPDATES_SOURCE: ObservableSource<PluginUpdatesSnapshot> = {
  getSnapshot: () => STATIC_PLUGIN_UPDATES_SNAPSHOT,
  subscribe: () => () => {},
}

function ProfileUpdatesDot() {
  return createElement("span", {
    "aria-hidden": true,
    "data-profile-updates-dot": "",
    className:
      "pointer-events-none absolute top-0.5 right-2.5 size-2 rounded-full bg-primary ring-2 ring-background",
  })
}

export const uiProfilePlugin = definePlugin<
  readonly ["ui", "slots", "router", "navigation", "i18n", "storage", "native"],
  ProfilePluginConfig,
  readonly ["pluginUpdates"]
>({
  manifest,
  inject: ["ui", "slots", "router", "navigation", "i18n", "storage", "native"] as const,
  optionalInject: ["pluginUpdates"] as const,
  configSchema: {
    type: "object",
    properties: {
      appName: { type: "string" },
      appNameEn: { type: "string" },
      appVersion: { type: "string" },
      appBuild: { type: "string" },
      repoUrl: { type: "string" },
      repoLabel: { type: "string" },
      license: { type: "string" },
      copyright: { type: "string" },
      iconUrl: { type: "string" },
    },
    additionalProperties: false,
  },
  apply(ctx, config: ProfilePluginConfig = {}) {
    const appNameZh = config.appName ?? "Fighting Club"
    const appNameEn = config.appNameEn ?? "Fighting Club"
    const appVersion = config.appVersion ?? "0.0.0"
    const appBuild = config.appBuild ?? "dev"
    const repoUrl = config.repoUrl ?? "https://github.com/Thatht137/ysu-client"
    const repoLabel = config.repoLabel ?? "Thatht137/ysu-client"
    const license = config.license ?? "GPL-3.0"
    const copyright = config.copyright ?? `© ${new Date().getFullYear()} Thatht137`

    ctx.i18n.register(profileDictionary)
    const store = profileStore.create(ctx.storage)
    const media = new AvatarMediaController({ blobs: ctx.storage.blobs })
    ctx.set("profile", { avatarUrl: media.urlSource })

    const unsubscribeStore = store.source.subscribe(() => {
      void media.syncToken(store.source.getSnapshot().avatarToken)
    })
    void media.syncToken(store.source.getSnapshot().avatarToken)

    let debugRefreshVersion = 0
    const debugRefreshListeners = new Set<() => void>()
    const debugRefreshSource = {
      getSnapshot: () => debugRefreshVersion,
      subscribe: (listener: () => void) => {
        debugRefreshListeners.add(listener)
        return () => {
          debugRefreshListeners.delete(listener)
        }
      },
    }

    ctx.effect(() => () => {
      debugRefreshListeners.clear()
      unsubscribeStore()
      media.dispose()
      store.dispose()
    })

    const groupTitleFor = (group: string, locale: PluginLocale): string => {
      const translateLocal = ctx.i18n.translator(profileDictionary)
      void locale
      switch (group) {
        case "main":
          return translateLocal("me.sectionMain")
        case "academic":
          return translateLocal("me.sectionAcademic")
        case "platform":
          return translateLocal("me.sectionPlatforms")
        case "fees":
          return translateLocal("me.sectionFees")
        case "life":
          return translateLocal("me.sectionLife")
        case "tools":
          return translateLocal("me.sectionTools")
        case "fun":
          return translateLocal("me.sectionFun")
        case "extras":
        case "plugins":
          return translateLocal("me.sectionExtras")
        default:
          return group
      }
    }

    const getFeatureGroups = (locale: PluginLocale): readonly ProfileNavGroup[] => {
      const appItems = ctx.navigation
        .forScope<AppNavigationEntry>("app")
        .filter((item) => item.group !== "account" && item.group !== "main")
      const uiSnapshot = ctx.ui.getSnapshot()
      const pages = uiSnapshot.pages
      const resolvedGroups = resolveNavigationGroups({
        items: appItems,
        navigationGroups: uiSnapshot.navigationGroups,
        locale,
        i18n: ctx.i18n,
        fallbackTitle: (groupKey) => groupTitleFor(groupKey, locale),
        normalizeGroupId: (id) => (id === "plugins" ? "extras" : id),
      })

      return resolvedGroups.map((resolved) => ({
        group: resolved.group,
        title: resolved.title,
        layout: resolved.layout,
        items: resolved.items.map((item) => {
          const targetPage = pages.find(
            (candidate) => candidate.pluginId === item.pluginId && candidate.id === item.page
          )
          const rawHref = pluginPageHref(item.pluginId, item.page, item.params)
          return {
            id: `${item.pluginId}:${item.id}`,
            href: ctx.router.href(rawHref),
            label: resolveContributionText({
              dictionary: targetPage?.dictionary,
              key: item.titleKey,
              literal: item.title ?? targetPage?.title ?? item.id,
              locale,
              pluginId: item.pluginId,
              i18n: ctx.i18n,
            }),
            icon: item.icon,
            onNavigate: () => {
              ctx.router.push({
                pluginId: item.pluginId,
                pageId: item.page,
                ...(item.params !== undefined ? { params: item.params } : {}),
              })
            },
          }
        }),
      }))
    }

    const pluginUpdatesSource = ctx.pluginUpdates?.state ?? STATIC_PLUGIN_UPDATES_SOURCE
    let meNavCleanup: (() => void) | null = null
    let meNavHasUpdates = false

    const syncMeNavigation = (): void => {
      const hasUpdates = pluginUpdatesSource.getSnapshot().count > 0
      if (meNavCleanup && hasUpdates === meNavHasUpdates) return
      meNavCleanup?.()
      meNavHasUpdates = hasUpdates
      meNavCleanup = ctx.ui.registerNavigation({
        id: "me",
        title: "我的",
        titleKey: "nav.me",
        page: "me",
        icon: User,
        group: "account",
        order: 900,
        primary: true,
        sidebar: false,
        ...(hasUpdates ? { badge: ProfileUpdatesDot } : {}),
      })
    }

    syncMeNavigation()
    const unsubscribePluginUpdates = pluginUpdatesSource.subscribe(syncMeNavigation)
    ctx.effect(() => () => {
      unsubscribePluginUpdates()
      meNavCleanup?.()
      meNavCleanup = null
    })

    ctx.ui.registerPage(
      {
        id: "me",
        route: "me",
        title: "我的",
        titleKey: "me.title",
        requiresProvider: false,
        primary: true,
        dictionary: profileDictionary,
        children: mePageChildren,
        store,
        inject: () => ({
          hooks: {
            avatarUrl: media.urlSource,
            navRevision: ctx.navigation.state,
            uiSnapshot: ctx.ui.state,
            pluginUpdates: pluginUpdatesSource,
          },
          appVersion,
          appBuild,
          getFeatureGroups,
          hasPluginsPage: () => ctx.navigation.resolve("plugins") !== undefined,
          avatarHref: ctx.router.href({ route: "avatar" }),
          navigateToAvatar: () => {
            ctx.router.push({ route: "avatar" })
          },
          settingsHref: ctx.router.href({ route: "settings" }),
          navigateToSettings: () => {
            ctx.router.push({ route: "settings" })
          },
          pluginsHref: ctx.router.href({ route: "plugins" }),
          navigateToPlugins: () => {
            ctx.router.push({ route: "plugins" })
          },
          aboutHref: ctx.router.href({ route: "about" }),
          navigateToAbout: () => {
            ctx.router.push({ route: "about" })
          },
        }),
      },
      MePage
    )

    ctx.slots.inject("shell.header.actions", () =>
      ctx.slots.register(
        {
          id: "me-header-actions",
          slot: "shell.header.actions",
          page: "me",
          order: 10,
          dictionary: profileDictionary,
          inject: () => ({
            hooks: {
              navRevision: ctx.navigation.state,
              pluginUpdates: pluginUpdatesSource,
            },
            hasPluginsPage: () => ctx.navigation.resolve("plugins") !== undefined,
            pluginsHref: ctx.router.href({ route: "plugins" }),
            navigateToPlugins: () => {
              ctx.router.push({ route: "plugins" })
            },
            settingsHref: ctx.router.href({ route: "settings" }),
            navigateToSettings: () => {
              ctx.router.push({ route: "settings" })
            },
          }),
        },
        MeHeaderActions
      )
    )

    ctx.ui.registerPage(
      {
        id: "avatar",
        route: "avatar",
        title: "自定义头像",
        titleKey: "avatar.title",
        requiresProvider: false,
        parent: "settings",
        dictionary: profileDictionary,
        store,
        inject: () => ({
          hooks: {
            avatarUrl: media.urlSource,
          },
          saveAvatarDataUrl: (dataUrl: string) => media.saveDataUrl(dataUrl),
          removeAvatar: () => media.remove(),
        }),
      },
      AvatarPage
    )

    ctx.ui.registerPage(
      {
        id: "about",
        route: "about",
        title: "关于",
        titleKey: "about.title",
        requiresProvider: false,
        parent: "me",
        dictionary: profileDictionary,
        children: aboutPageChildren,
        inject: () => ({
          getAppName: (locale: PluginLocale) => (locale === "en" ? appNameEn : appNameZh),
          appVersion,
          appBuild,
          repoUrl,
          repoLabel,
          license,
          copyright,
          ...(config.iconUrl !== undefined ? { iconUrl: config.iconUrl } : {}),
          navigateToAcknowledgments: () => {
            ctx.router.push({ route: "acknowledgments" })
          },
          navigateToDebug: () => {
            ctx.router.push({ route: "debug" })
          },
        }),
      },
      AboutPage
    )

    ctx.ui.registerPage(
      {
        id: "acknowledgments",
        route: "acknowledgments",
        title: "开源鸣谢",
        titleKey: "acknowledgments.title",
        requiresProvider: false,
        parent: "about",
        dictionary: profileDictionary,
        inject: () => ({ loadNotices: loadOssNotices }),
      },
      AcknowledgmentsPage
    )

    ctx.ui.registerPage(
      {
        id: "debug",
        route: "debug",
        title: "Debug",
        titleKey: "debug.title",
        requiresProvider: false,
        parent: "about",
        dictionary: profileDictionary,
        children: debugPageChildren,
        pullRefresh: {
          onRefresh: async () => {
            debugRefreshVersion += 1
            for (const listener of debugRefreshListeners) {
              listener()
            }
          },
        },
        inject: () => ({
          hooks: {
            location: ctx.router.current,
            refreshVersion: debugRefreshSource,
          },
          collectDiagnostics: (): RuntimeDiagnosticsSnapshot => {
            const screen =
              typeof window !== "undefined" && window.screen
                ? `${Math.round(window.screen.width * (window.devicePixelRatio || 1))}x${Math.round(window.screen.height * (window.devicePixelRatio || 1))}`
                : "N/A"
            const viewport =
              typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "N/A"
            const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "N/A"
            return {
              isNative: ctx.native.isNative,
              platform: ctx.native.platform,
              screen,
              viewport,
              userAgent,
              nativeCapabilities: ctx.native.capabilities.list(),
            }
          },
          getDeviceInfo: () => ctx.native.getDeviceInfo(),
          invokeCapability: (id: string, method: string, payload?: Record<string, unknown>) =>
            ctx.native.capabilities.invoke(id, method, payload),
        }),
      },
      DebugPage
    )

    ctx.slots.inject("shell.sidebar.footer", () =>
      ctx.slots.register(
        {
          id: "profile-sidebar-footer",
          slot: "shell.sidebar.footer",
          order: 10,
          dictionary: profileDictionary,
          store,
          inject: () => ({
            hooks: {
              avatarUrl: media.urlSource,
            },
            appVersion,
            appBuild,
            meHref: ctx.router.href({ route: "me" }),
            navigateToMe: () => {
              ctx.router.push({ route: "me" })
            },
            aboutHref: ctx.router.href({ route: "about" }),
            navigateToAbout: () => {
              ctx.router.push({ route: "about" })
            },
          }),
        },
        SidebarProfileFooter
      )
    )

    ctx.slots.inject("settings.appearance", () =>
      ctx.slots.register(
        {
          id: "profile-appearance-avatar",
          slot: "settings.appearance",
          order: 30,
          dictionary: profileDictionary,
          inject: () => ({
            avatarHref: ctx.router.href({ route: "avatar" }),
            navigateToAvatar: () => {
              ctx.router.push({ route: "avatar" })
            },
          }),
        },
        AppearanceAvatarRow
      )
    )
  },
})

export const profilePlugin = uiProfilePlugin
export default uiProfilePlugin
