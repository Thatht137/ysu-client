import { defineDictionary } from "@orahako/sdk"

export const analyticsDictionary = defineDictionary({
  zh: {
    settings: {
      analyticsTitle: "匿名统计",
      analyticsEnabled: "参与匿名统计",
      analyticsDesc: "帮助了解设备与版本分布，不包含任何个人或隐私数据",
    },
  },
  en: {
    settings: {
      analyticsTitle: "Anonymous Analytics",
      analyticsEnabled: "Participate in Anonymous Analytics",
      analyticsDesc:
        "Share anonymous app version and platform stats. No personal data is collected.",
    },
  },
})

export type AnalyticsDictionary = typeof analyticsDictionary
