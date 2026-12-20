import { definePlugin, PLUGIN_API_VERSION, type PluginConfig } from "@orahako/sdk"
import { blurActiveElement } from "@orahako/ui-primitives"
import { AnnouncementDialog, type AnnouncementDialogInject } from "./dialog"
import { announcementDictionary } from "./dictionary"
import { ConfiguredAnnouncementService } from "./service"
import { announcementStore } from "./store"
import type { PluginAnnouncement } from "./contract"

export const ANNOUNCEMENT_PLUGIN_ID = "orahako.announcement"

export interface AnnouncementPluginConfig extends PluginConfig {
  readonly endpoint?: string
}

export const announcementConfigSchema = {
  type: "object",
  properties: {
    endpoint: { type: "string", minLength: 1 },
  },
  additionalProperties: false,
} as const

export const announcementPlugin = definePlugin({
  manifest: {
    id: ANNOUNCEMENT_PLUGIN_ID,
    name: "应用公告",
    version: "1.0.0",
    apiVersion: PLUGIN_API_VERSION,
    kind: "runtime",
    provides: ["announcement"],
    providerIndependent: true,
    entry: "index.js",
    inject: ["slots", "i18n", "storage"],
  },
  inject: ["slots", "i18n", "storage"] as const,
  optionalInject: ["packageRuntime", "router", "navigation"] as const,
  configSchema: announcementConfigSchema,
  apply(ctx, config: AnnouncementPluginConfig = {}) {
    const service = new ConfiguredAnnouncementService({
      endpoint: config.endpoint,
      storage: ctx.storage.local,
    })
    const storeInstance = announcementStore.create()
    let disposed = false
    let pendingAnnouncement: PluginAnnouncement | null = null
    let unsubscribeNavigation: (() => void) | undefined

    const stopWaitingForNavigation = () => {
      unsubscribeNavigation?.()
      unsubscribeNavigation = undefined
    }

    const presentAnnouncement = (item: PluginAnnouncement) => {
      if (disposed) return
      if (item.action && (!ctx.router || !ctx.navigation?.resolve(item.action.route))) {
        pendingAnnouncement = item
        if (!unsubscribeNavigation && ctx.navigation) {
          unsubscribeNavigation = ctx.navigation.state.subscribe(() => {
            if (pendingAnnouncement) presentAnnouncement(pendingAnnouncement)
          })
        }
        return
      }

      pendingAnnouncement = null
      stopWaitingForNavigation()
      if (item.expireAt && new Date(item.expireAt).getTime() <= Date.now()) return
      blurActiveElement()
      storeInstance.actions.present(item)
    }

    ctx.effect(() => () => {
      disposed = true
      pendingAnnouncement = null
      stopWaitingForNavigation()
      service.dispose()
      storeInstance.dispose()
    })

    ctx.i18n.register(announcementDictionary)
    ctx.set("announcement", service)

    ctx.slots.inject("shell.overlay", () =>
      ctx.slots.register(
        {
          id: "announcement-dialog",
          slot: "shell.overlay",
          dictionary: announcementDictionary,
          store: storeInstance,
          inject: (): AnnouncementDialogInject => ({
            dismiss: (id: string) => {
              service.dismiss(id)
            },
            ...(ctx.router && ctx.navigation
              ? {
                  navigate: (action) => {
                    if (!ctx.navigation?.resolve(action.route)) return
                    const { id, openRoute, ...remainingParams } = action.params ?? {}
                    if (id && openRoute && ctx.navigation.resolve(openRoute)?.pluginId === id) {
                      ctx.router?.push({
                        route: openRoute,
                        ...(Object.keys(remainingParams).length > 0
                          ? { params: remainingParams }
                          : {}),
                      })
                      return
                    }
                    ctx.router?.push({
                      route: action.route,
                      ...(action.params ? { params: action.params } : {}),
                    })
                  },
                }
              : {}),
          }),
        },
        AnnouncementDialog
      )
    )

    if (service.endpoint && ctx.packageRuntime?.getUpdatesEnabled?.() !== false) {
      void service.check().then((item) => {
        if (disposed || !item) return
        presentAnnouncement(item)
      })
    }
  },
})
