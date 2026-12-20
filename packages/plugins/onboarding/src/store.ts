import { defineDictionary, defineStore, type StoreInstance } from "@orahako/sdk"

export const onboardingDictionary = defineDictionary({
  zh: {
    brand: "Fighting Club",
    welcomeTitle: "欢迎使用 Fighting Club",
    getStarted: "开始设置",
    title: "初次设置",
    beforeStartTitle: "开始之前",
    beforeStartDesc: "请先了解以下使用须知与隐私说明",
    termUnofficialTitle: "非官方第三方客户端",
    termUnofficialDesc: "与学校官方无隶属关系，课表、考试与成绩等数据请以学校教务系统为准。",
    termLocalTitle: "凭证仅保存于本地",
    termLocalDescNative: "学号、密码与登录态仅保存于当前设备本地，请求直连学校服务器。",
    termLocalDescWeb: "登录信息保存在当前浏览器。教务请求经代理转发，请只使用可信的代理。",
    termPluginsTitle: "外部插件说明",
    termPluginsDesc: "插件与应用共享权限，可访问登录信息和教务数据。请只安装可信来源的插件。",
    analyticsTitle: "参与匿名统计",
    analyticsDesc:
      "仅采集应用版本、屏幕分辨率与设备平台信息，不含个人身份或教务数据，可随时在设置中关闭。",
    agreeAndContinue: "同意并继续",
    onlineServicesTitle: "内置在线服务",
    onlineServicesDesc: "以下服务可随时关闭，不影响直连学校查询。",
    onlineServicesMarketTitle: "插件市场",
    onlineServicesMarketDesc: "发现并安装社区主题、界面与校园扩展",
    onlineServicesUpdatesTitle: "检查应用更新",
    onlineServicesUpdatesDesc: "启动时从 GitHub 检查 Fighting Club 新版本",
    onlineServicesManifestToggle: "查看数据传输清单与安全边界",
    onlineServicesBoundaryNote:
      "可在「设置 → 在线服务与隐私」中调整这些选项。插件目录和更新检查无需教务账号密码。",
    onlineServicesManifestMarketHost: "raw.githubusercontent.com · github.com",
    onlineServicesManifestMarketDesc: "启用后从 GitHub 获取社区插件目录。自定义来源由你指定。",
    onlineServicesManifestUpdatesHost: "api.github.com · github.com",
    onlineServicesManifestUpdatesDesc: "读取本项目的发布信息，按需下载并校验更新包。",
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
    brand: "Fighting Club",
    welcomeTitle: "Welcome to Fighting Club",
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
      "Sign-in details are stored in this browser. Only use a trusted proxy for academic requests.",
    termPluginsTitle: "Third-party plugins",
    termPluginsDesc:
      "Plugins share app permissions and can read sign-in and academic data. Install only trusted plugins.",
    analyticsTitle: "Anonymous analytics",
    analyticsDesc:
      "Collects only app version, screen size, and platform info—never personal or academic data. You can disable this anytime in Settings.",
    agreeAndContinue: "Agree and continue",
    onlineServicesTitle: "Built-in Online Services",
    onlineServicesDesc: "You can turn these services off and still connect to your school.",
    onlineServicesMarketTitle: "Plugin Marketplace",
    onlineServicesMarketDesc: "Discover and install community themes, shells, and extensions",
    onlineServicesUpdatesTitle: "App Updates",
    onlineServicesUpdatesDesc: "Check GitHub for new Fighting Club releases on startup",
    onlineServicesManifestToggle: "View data transmission & security boundaries",
    onlineServicesBoundaryNote:
      "None of these services ever receive your school credentials. You can change these choices anytime in Settings → Online Services & Privacy.",
    onlineServicesManifestMarketHost: "raw.githubusercontent.com · github.com",
    onlineServicesManifestMarketDesc:
      "When enabled, loads the community catalog from GitHub or your custom source.",
    onlineServicesManifestUpdatesHost: "api.github.com · github.com",
    onlineServicesManifestUpdatesDesc:
      "Reads release metadata. Update downloads are verified on this device.",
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
