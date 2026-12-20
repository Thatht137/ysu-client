import { defineLazyPlugin } from "@orahako/sdk"
import { pluginManagerManifest, pluginManagerNavSpec, pluginManagerTitleDictionary } from "./meta"

export const lazyPluginManagerPlugin = defineLazyPlugin({
  manifest: pluginManagerManifest,
  pages: [
    {
      id: "plugins",
      route: "plugins",
      title: "扩展管理",
      titleKey: "title",
      requiresProvider: false,
      parent: "settings",
      dictionary: pluginManagerTitleDictionary,
    },
    {
      id: "detail",
      route: "plugin-detail",
      title: "插件详情",
      titleKey: "detailTitle",
      requiresProvider: false,
      parent: "plugins",
      dictionary: pluginManagerTitleDictionary,
    },
  ],
  navigation: [pluginManagerNavSpec],
  load: () => import("./index"),
})

export default lazyPluginManagerPlugin
