import { defineDictionary, defineStore, type StoreInstance } from "@orahako/sdk"

export const onboardingDictionary = defineDictionary({
  zh: {
    brand: "酸橙盒",
    welcomeTitle: "欢迎使用酸橙盒",
    getStarted: "开始设置",
    title: "初次设置",
    beforeStartTitle: "开始之前",
    beforeStartDesc: "请先了解以下使用须知与隐私说明",
    termUnofficialTitle: "非官方第三方客户端",
    termUnofficialDesc: "与学校官方无隶属关系，课表、考试与成绩等数据请以学校教务系统为准。",
    termLocalTitle: "凭证仅保存于本地",
    termLocalDescNative: "学号、密码与登录态仅保存于当前设备本地，请求直连学校服务器。",
    termLocalDescWeb: "学号、密码与登录态仅保存于当前浏览器本地，请求经代理转发且不记录账号凭证。",
    termPluginsTitle: "外部插件说明",
    termPluginsDesc: "第三方插件由对应作者维护并运行于应用内，请仅安装来自可信来源的插件。",
    analyticsTitle: "参与匿名统计",
    analyticsDesc:
      "仅采集应用版本、屏幕分辨率与设备平台信息，不含个人身份或教务数据，可随时在设置中关闭。",
    agreeAndContinue: "同意并继续",
    onlineServicesTitle: "内置在线服务",
    onlineServicesDesc: "核心功能完全本地运行，以下在线服务仅作轻量便利，可按需开关",
    onlineServicesMarketTitle: "插件市场",
    onlineServicesMarketDesc: "发现并安装社区主题、界面与校园扩展",
    onlineServicesUpdatesTitle: "更新检查与官方公告",
    onlineServicesUpdatesDesc: "启动时检查版本更新并获取官方公告",
    onlineServicesCloudHostingTitle: "日程托管便利",
    onlineServicesCloudHostingDesc: "用于 WebCal 日历订阅与临时日程分享（仅主动开启时上传）",
    onlineServicesManifestToggle: "查看数据传输清单与安全边界",
    onlineServicesBoundaryNote:
      "所有内置在线服务均不接触或上传教务账号密码；可随时在「设置 → 在线服务与隐私」中调整。",
    onlineServicesManifestMarketHost: "orahako.welain.com",
    onlineServicesManifestMarketDesc: "仅拉取公开的插件索引与安装包，不上传个人数据。",
    onlineServicesManifestUpdatesHost: "orahako.welain.com",
    onlineServicesManifestUpdatesDesc: "仅拉取版本信息与公告内容，不上传个人数据。",
    onlineServicesManifestScheduleHost: "orahako.welain.com",
    onlineServicesManifestScheduleDesc:
      "仅在主动开启订阅或分享时上传日历文本（最长保留 180 天 / 7 天），可随时清除。",
    onlineServicesManifestAnalyticsHost: "api.welain.com",
    onlineServicesManifestAnalyticsDesc:
      "仅上报应用版本与系统环境等匿名统计，不含身份标识或课表内容。",
    onlineServicesContinue: "使用以上配置继续",
    onlineServicesLocalOnly: "仅本地运行（全部关闭）",
    chooseSchool: "选择你的学校",
    chooseSchoolDesc: "选择所属院校以接入对应的教务与校园服务",
    online: "在线插件",
    builtin: "内置",
    localImported: "本地导入",
    loadingSchools: "正在获取在线学校…",
    discoveryFailed: "无法获取在线学校列表",
    moreSchools: "探索更多学校",
    importPlugin: "导入自定义插件",
    importingPlugin: "正在导入…",
    importSuccessSchool: "已导入“{name}”，请确认后继续",
    importSuccessOther: "已安装插件“{name}”（未包含新的学校服务）",
    importFailed: "导入失败：{reason}",
    importFailedGeneric: "插件导入失败，请确认文件为有效的插件包",
    sideloadWarningTitle: "导入自定义插件",
    sideloadWarningDesc:
      "本地插件包未经插件市场审核，安装后将在应用内运行。请仅导入来自可信来源的插件文件。",
    sideloadWarningDontShow: "不再提醒",
    sideloadWarningCancel: "取消",
    sideloadWarningContinue: "选择插件包",
    schoolLocked: "确认后将无法修改",
    confirm: "确认并继续",
    installing: "正在配置…",
    installFailed: "获取失败，请重试",
    permissions: "系统权限",
    permissionsDesc: "按需开启提醒与后台保活，随时可在系统设置中调整",
    notifications: "通知提醒",
    exactAlarm: "精确日程闹钟",
    battery: "后台稳定运行",
    noPermissions: "当前环境暂无需要配置的额外权限",
    allow: "开启",
    enabled: "已开启",
    retry: "重试",
    skip: "跳过",
    finish: "进入登录",
    debugTitle: "初始化向导",
    debugCompleted: "已完成",
    debugIncomplete: "未完成",
    debugSchoolLabel: "已锁定学校",
    debugSchoolNone: "未选择",
    debugPreviewDesc:
      "以只读预览模式从头体验所有引导步骤，不会修改已锁定的学校、登录状态或偏好设置。",
    debugPreviewAction: "预览初始化向导",
    previewBadge: "预览模式",
    exitPreview: "退出预览",
  },
  en: {
    brand: "Orahako",
    welcomeTitle: "Welcome to Orahako",
    getStarted: "Get Started",
    title: "Setup",
    beforeStartTitle: "Before you begin",
    beforeStartDesc: "Please review these usage notes and privacy details",
    termUnofficialTitle: "Unofficial third-party client",
    termUnofficialDesc:
      "Independent from your institution. Always verify schedules, exams, and grades against official systems.",
    termLocalTitle: "Credentials stay on your device",
    termLocalDescNative:
      "Your student ID, password, and session are stored locally on this device and connect directly to your school.",
    termLocalDescWeb:
      "Your student ID, password, and session stay in your browser. Requests are proxied without logging credentials.",
    termPluginsTitle: "Third-party plugins",
    termPluginsDesc:
      "External plugins are maintained by their authors. Only install plugins from sources you trust.",
    analyticsTitle: "Anonymous analytics",
    analyticsDesc:
      "Collects only app version, screen size, and platform info—never personal or academic data. You can disable this anytime in Settings.",
    agreeAndContinue: "Agree and continue",
    onlineServicesTitle: "Built-in Online Services",
    onlineServicesDesc:
      "Core features run locally. The optional online services below are lightweight conveniences you can toggle anytime.",
    onlineServicesMarketTitle: "Plugin Marketplace",
    onlineServicesMarketDesc: "Discover and install community themes, shells, and extensions",
    onlineServicesUpdatesTitle: "Updates & Announcements",
    onlineServicesUpdatesDesc: "Check for version updates and official announcements on startup",
    onlineServicesCloudHostingTitle: "Schedule Hosting",
    onlineServicesCloudHostingDesc:
      "Powers WebCal subscriptions and temporary schedule links (uploads only when enabled)",
    onlineServicesManifestToggle: "View data transmission & security boundaries",
    onlineServicesBoundaryNote:
      "None of these services ever receive your school credentials. You can change these choices anytime in Settings → Online Services & Privacy.",
    onlineServicesManifestMarketHost: "orahako.welain.com",
    onlineServicesManifestMarketDesc:
      "Fetches public plugin indexes and packages only; no personal data is uploaded.",
    onlineServicesManifestUpdatesHost: "orahako.welain.com",
    onlineServicesManifestUpdatesDesc:
      "Fetches release metadata and announcements only; no personal data is uploaded.",
    onlineServicesManifestScheduleHost: "orahako.welain.com",
    onlineServicesManifestScheduleDesc:
      "Uploads calendar text only when you enable WebCal or create a share link (kept up to 180d / 7d), revocable anytime.",
    onlineServicesManifestAnalyticsHost: "api.welain.com",
    onlineServicesManifestAnalyticsDesc:
      "Sends only anonymous app version and platform metadata — never student IDs or schedule data.",
    onlineServicesContinue: "Continue with these settings",
    onlineServicesLocalOnly: "Local only (turn all off)",
    chooseSchool: "Choose your school",
    chooseSchoolDesc: "Select your institution to connect academic services",
    online: "Online plugin",
    builtin: "Built-in",
    localImported: "Local",
    loadingSchools: "Loading online schools…",
    discoveryFailed: "Could not load online schools",
    moreSchools: "Explore more schools",
    importPlugin: "Import plugin",
    importingPlugin: "Importing…",
    importSuccessSchool: "Imported {name}. Confirm below to continue.",
    importSuccessOther: "Installed {name} (no new school provider added).",
    importFailed: "Import failed: {reason}",
    importFailedGeneric: "Failed to import plugin. Make sure the file is a valid plugin package.",
    sideloadWarningTitle: "Import custom plugin",
    sideloadWarningDesc:
      "Local plugin packages are not reviewed by the marketplace and run inside the app. Only import files from sources you trust.",
    sideloadWarningDontShow: "Don't show again",
    sideloadWarningCancel: "Cancel",
    sideloadWarningContinue: "Choose ZIP file",
    schoolLocked: "Cannot be changed after confirmation",
    confirm: "Confirm and continue",
    installing: "Configuring…",
    installFailed: "Download failed. Try again.",
    permissions: "Permissions",
    permissionsDesc: "Enable reminders and background sync as needed",
    notifications: "Notifications",
    exactAlarm: "Exact reminders",
    battery: "Background activity",
    noPermissions: "No extra permissions required in this environment",
    allow: "Allow",
    enabled: "Allowed",
    retry: "Retry",
    skip: "Skip",
    finish: "Continue to sign in",
    debugTitle: "Onboarding Wizard",
    debugCompleted: "Completed",
    debugIncomplete: "Incomplete",
    debugSchoolLabel: "Locked school",
    debugSchoolNone: "None",
    debugPreviewDesc:
      "Walk through every onboarding step in read-only preview mode without changing your locked school, session, or preferences.",
    debugPreviewAction: "Preview onboarding wizard",
    previewBadge: "Preview",
    exitPreview: "Exit preview",
  },
})

export type OnboardingDictionary = typeof onboardingDictionary

export interface OnboardingState {
  readonly completed: boolean
  readonly selectedSchoolId: string | null
  readonly skipSideloadWarning: boolean
}

export const onboardingStore = defineStore({
  init: (): OnboardingState => ({
    completed: false,
    selectedSchoolId: null,
    skipSideloadWarning: false,
  }),
  persist: {
    key: "onboarding",
    mode: "local",
    version: 1,
  },
  actions: {
    selectSchool(ctx, schoolId: string) {
      ctx.set((prev) => ({
        ...prev,
        selectedSchoolId: schoolId,
      }))
    },
    setSkipSideloadWarning(ctx, skipSideloadWarning: boolean) {
      ctx.set((prev) =>
        prev.skipSideloadWarning === skipSideloadWarning ? prev : { ...prev, skipSideloadWarning }
      )
    },
    complete(ctx) {
      ctx.set((prev) => ({
        ...prev,
        completed: true,
      }))
    },
    reset(ctx) {
      ctx.reset()
    },
  },
})

export type OnboardingStoreInstance = StoreInstance<
  OnboardingState,
  typeof onboardingStore.spec.actions
>
