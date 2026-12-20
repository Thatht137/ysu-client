import { useEffect, useState, type ReactNode } from "react"
import {
  AlarmClock,
  Bell,
  Calendar,
  ChevronDown,
  Copy,
  Cpu,
  FileDown,
  Globe,
  MapPin,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import {
  Badge,
  Button,
  cn,
  EmptyState,
  GroupedList,
  GroupedListIcon,
  SettingsSection,
  Spinner,
  SwipeableTabsPanels,
  Tabs,
  TabsList,
  TabsTrigger,
  useHaptics,
} from "@orahako/ui-primitives"
import type {
  DerivedComponentProps,
  HostPlatform,
  NativeCapabilityDescriptor,
  NativeHostDeviceInfo,
  ObservableSource,
  RouteLocation,
  SlotComponent,
} from "@orahako/sdk"
import "../slots-declare"
import type { ProfileDictionary } from "../dictionary"

export const debugPageChildren = {
  "debug.panels": { kind: "list" },
} as const

export interface RuntimeDiagnosticsSnapshot {
  readonly isNative: boolean
  readonly platform?: HostPlatform
  readonly screen: string
  readonly viewport: string
  readonly userAgent: string
  readonly nativeCapabilities: readonly NativeCapabilityDescriptor[]
}

export interface DebugPageInject {
  readonly hooks: {
    readonly location: ObservableSource<RouteLocation>
    readonly refreshVersion: ObservableSource<number>
  }
  readonly collectDiagnostics: () => RuntimeDiagnosticsSnapshot
  readonly getDeviceInfo?: () => Promise<NativeHostDeviceInfo | undefined>
  readonly invokeCapability?: (
    id: string,
    method: string,
    payload?: Record<string, unknown>
  ) => Promise<unknown>
}

export type DebugPageProps = DerivedComponentProps<
  Record<string, never>,
  ProfileDictionary,
  typeof debugPageChildren,
  undefined,
  DebugPageInject
>

interface LabResult {
  readonly label: string
  readonly ok: boolean
  readonly durationMs: number
  readonly output: string
}

interface LabActionItem {
  readonly id: string
  readonly label: string
  readonly invokeLabel: string
  readonly run: () => Promise<unknown>
}

interface LabGroup {
  readonly capId: string
  readonly title: string
  readonly icon: ReactNode
  readonly actions: readonly LabActionItem[]
}

function formatResult(value: unknown): string {
  if (value === undefined) return "(void)"
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return String(value)
  }
}

function DiagnosticRow({
  label,
  value,
  mono = true,
}: {
  readonly label: string
  readonly value: ReactNode
  readonly mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        className={cn("min-w-0 truncate text-right text-foreground", mono && "font-mono text-xs")}
      >
        {value}
      </span>
    </div>
  )
}

export const DebugPage: SlotComponent<DebugPageProps> = (props) => {
  const { t, renderSlot, getDeviceInfo, invokeCapability } = props
  const location = props.useLocation()
  const refreshVersion = props.useRefreshVersion()
  const performHaptic = useHaptics()

  const [activeTab, setActiveTab] = useState("overview")
  const [deviceInfo, setDeviceInfo] = useState<NativeHostDeviceInfo | undefined>(undefined)
  const [expandedCap, setExpandedCap] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<{
    readonly capId: string
    readonly label: string
  } | null>(null)
  const [labResults, setLabResults] = useState<Record<string, LabResult>>({})

  const diag = props.collectDiagnostics()
  const extraPanels = renderSlot("debug.panels")
  const capMap = new Map(diag.nativeCapabilities.map((cap) => [`${cap.id}@${cap.version}`, cap]))
  const capIds = new Set(capMap.keys())
  const hasMethod = (capId: string, method: string): boolean => {
    const cap = capMap.get(capId)
    if (!cap) return false
    return !cap.methods || cap.methods.includes(method)
  }
  const hasLab = Boolean(invokeCapability && diag.nativeCapabilities.length > 0)
  const resolvedTab = activeTab === "lab" && !hasLab ? "overview" : activeTab

  useEffect(() => {
    if (!getDeviceInfo) return
    let active = true
    void getDeviceInfo()
      .then((info) => {
        if (active) setDeviceInfo(info)
      })
      .catch(() => {
        if (active) setDeviceInfo(undefined)
      })
    return () => {
      active = false
    }
  }, [getDeviceInfo, refreshVersion])

  async function copyText(text: string): Promise<void> {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(text)
      performHaptic("confirm")
      toast.success(t("debug.copied"))
    } catch {
      // Clipboard may be unavailable in restricted WebViews.
    }
  }

  async function runLab(
    capId: string,
    label: string,
    action: () => Promise<unknown>
  ): Promise<void> {
    setBusyAction({ capId, label })
    const startedAt = Date.now()
    try {
      const data = await action()
      setLabResults((prev) => ({
        ...prev,
        [capId]: {
          label,
          ok: true,
          durationMs: Date.now() - startedAt,
          output: formatResult(data),
        },
      }))
    } catch (error) {
      performHaptic("reject")
      setLabResults((prev) => ({
        ...prev,
        [capId]: {
          label,
          ok: false,
          durationMs: Date.now() - startedAt,
          output: error instanceof Error ? error.message : String(error),
        },
      }))
    } finally {
      setBusyAction(null)
    }
  }

  function clearLabResult(capId: string): void {
    setLabResults((prev) => {
      const next = { ...prev }
      delete next[capId]
      return next
    })
  }

  const deviceSummary = deviceInfo
    ? [deviceInfo.manufacturer, deviceInfo.model, deviceInfo.osVersion].filter(Boolean).join(" · ")
    : undefined
  const sdkApiVersion = deviceInfo?.sdkApiVersion ?? deviceInfo?.androidSDKVersion

  const labGroups: LabGroup[] = invokeCapability
    ? [
        ...(capIds.has("calendar.sync@1")
          ? [
              {
                capId: "calendar.sync@1",
                title: t("debug.groupCalendar"),
                icon: <Calendar className="size-4" />,
                actions: [
                  {
                    id: "cal-check",
                    label: t("debug.actionCalendarCheck"),
                    invokeLabel: "calendar.sync@1.checkPermissions",
                    run: () => invokeCapability("calendar.sync@1", "checkPermissions"),
                  },
                  {
                    id: "cal-req",
                    label: t("debug.actionCalendarRequest"),
                    invokeLabel: "calendar.sync@1.requestPermissions",
                    run: () => invokeCapability("calendar.sync@1", "requestPermissions"),
                  },
                  {
                    id: "cal-sync",
                    label: t("debug.actionCalendarSync"),
                    invokeLabel: "calendar.sync@1.sync(debug)",
                    run: () => {
                      const startAt = Date.now() + 30 * 60 * 1000
                      return invokeCapability("calendar.sync@1", "sync", {
                        namespace: "debug",
                        events: [
                          {
                            uid: "debug-test-event",
                            title: "Fighting Club Debug Event",
                            location: "Debug Room",
                            description: "Generated from Debug Lab",
                            startAt,
                            endAt: startAt + 45 * 60 * 1000,
                            remindMinutes: 10,
                          },
                        ],
                      })
                    },
                  },
                  {
                    id: "cal-clear",
                    label: t("debug.actionCalendarClear"),
                    invokeLabel: "calendar.sync@1.clear(debug)",
                    run: () => invokeCapability("calendar.sync@1", "clear", { namespace: "debug" }),
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("notifications.core@1")
          ? [
              {
                capId: "notifications.core@1",
                title: t("debug.groupNotifications"),
                icon: <Bell className="size-4" />,
                actions: [
                  {
                    id: "notify-check",
                    label: t("debug.actionNotifyCheck"),
                    invokeLabel: "notifications.core@1.checkPermissions",
                    run: () => invokeCapability("notifications.core@1", "checkPermissions"),
                  },
                  {
                    id: "notify-req",
                    label: t("debug.actionNotifyRequest"),
                    invokeLabel: "notifications.core@1.requestPermissions",
                    run: () => invokeCapability("notifications.core@1", "requestPermissions"),
                  },
                  {
                    id: "notify-post",
                    label: t("debug.actionNotifyPost"),
                    invokeLabel: "notifications.core@1.post",
                    run: async () => {
                      if (hasMethod("notifications.core@1", "ensureChannel")) {
                        await invokeCapability("notifications.core@1", "ensureChannel", {
                          id: "debug",
                          name: "Debug Notifications",
                          importance: "high",
                        })
                      }
                      return invokeCapability("notifications.core@1", "post", {
                        channelId: "debug",
                        title: "Fighting Club Debug",
                        body: "Test local notification from Debug Lab",
                      })
                    },
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("reminders.classes@1")
          ? [
              {
                capId: "reminders.classes@1",
                title: t("debug.groupReminders"),
                icon: <AlarmClock className="size-4" />,
                actions: [
                  {
                    id: "rem-live",
                    label: t("debug.actionReminderLiveUpdate"),
                    invokeLabel: "reminders.classes@1.checkLiveUpdateSupport",
                    run: () => invokeCapability("reminders.classes@1", "checkLiveUpdateSupport"),
                  },
                  {
                    id: "rem-debug",
                    label: t("debug.actionReminderDebug"),
                    invokeLabel: "reminders.classes@1.debug",
                    run: () => invokeCapability("reminders.classes@1", "debug"),
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("native.geolocation@1")
          ? [
              {
                capId: "native.geolocation@1",
                title: t("debug.groupGeolocation"),
                icon: <MapPin className="size-4" />,
                actions: [
                  ...(hasMethod("native.geolocation@1", "checkPermissions")
                    ? [
                        {
                          id: "geo-check",
                          label: t("debug.actionGeoCheck"),
                          invokeLabel: "native.geolocation@1.checkPermissions",
                          run: () => invokeCapability("native.geolocation@1", "checkPermissions"),
                        },
                      ]
                    : []),
                  ...(hasMethod("native.geolocation@1", "requestPermissions")
                    ? [
                        {
                          id: "geo-req",
                          label: t("debug.actionGeoRequest"),
                          invokeLabel: "native.geolocation@1.requestPermissions",
                          run: () => invokeCapability("native.geolocation@1", "requestPermissions"),
                        },
                      ]
                    : []),
                  {
                    id: "geo-pos",
                    label: t("debug.actionGeoPosition"),
                    invokeLabel: "native.geolocation@1.getCurrentPosition",
                    run: () =>
                      invokeCapability("native.geolocation@1", "getCurrentPosition", {
                        enableHighAccuracy: false,
                        timeout: 10000,
                      }),
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("native.files@1")
          ? [
              {
                capId: "native.files@1",
                title: t("debug.groupFiles"),
                icon: <FileDown className="size-4" />,
                actions: [
                  {
                    id: "files-export",
                    label: t("debug.actionFilesExport"),
                    invokeLabel: "native.files@1.exportTextFile",
                    run: () =>
                      invokeCapability("native.files@1", "exportTextFile", {
                        fileName: "orahako-debug.ics",
                        mimeType: "text/calendar",
                        content:
                          "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Fighting Club//Debug//EN\r\nEND:VCALENDAR\r\n",
                      }),
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("native.secure-storage@1")
          ? [
              {
                capId: "native.secure-storage@1",
                title: t("debug.groupSecureStorage"),
                icon: <ShieldCheck className="size-4" />,
                actions: [
                  {
                    id: "secure-selftest",
                    label: t("debug.actionSecureCheck"),
                    invokeLabel: "native.secure-storage@1.selfTest",
                    run: async () => {
                      const key = "__orahako_debug_probe__"
                      const expected = `ok-${Date.now()}`
                      await invokeCapability("native.secure-storage@1", "setItem", {
                        key,
                        value: expected,
                      })
                      const read = await invokeCapability("native.secure-storage@1", "getItem", {
                        key,
                      })
                      await invokeCapability("native.secure-storage@1", "removeItem", { key })
                      return { expected, read }
                    },
                  },
                ],
              },
            ]
          : []),
        ...(capIds.has("native.webview@1")
          ? [
              {
                capId: "native.webview@1",
                title: t("debug.groupWebView"),
                icon: <Globe className="size-4" />,
                actions: [
                  {
                    id: "webview-check",
                    label: t("debug.actionWebViewCheck"),
                    invokeLabel: "native.webview@1.check",
                    run: () => invokeCapability("native.webview@1", "check"),
                  },
                ],
              },
            ]
          : []),
      ]
    : []

  const tabValues = hasLab ? ["overview", "lab", "panels"] : ["overview", "panels"]

  return (
    <div className="flex flex-col gap-4" data-page="debug">
      <h1 className="hidden text-2xl font-bold md:block">{t("debug.title")}</h1>

      <Tabs value={resolvedTab} onValueChange={setActiveTab} swipeable={false} className="gap-4">
        <TabsList className="w-full md:w-fit">
          <TabsTrigger value="overview">{t("debug.tabOverview")}</TabsTrigger>
          {hasLab ? <TabsTrigger value="lab">{t("debug.tabLab")}</TabsTrigger> : null}
          <TabsTrigger value="panels">{t("debug.tabPanels")}</TabsTrigger>
        </TabsList>

        <SwipeableTabsPanels
          values={tabValues}
          value={resolvedTab}
          onValueChange={(next) => {
            if (next !== resolvedTab) {
              performHaptic("segmentTick")
              setActiveTab(next)
            }
          }}
          className="min-h-[calc(100dvh-14rem)] md:min-h-0"
        >
          <div
            role="tabpanel"
            data-debug-tab="overview"
            hidden={resolvedTab !== "overview"}
            className={cn("flex flex-col gap-5", resolvedTab !== "overview" && "hidden")}
          >
            <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 font-medium",
                  diag.isNative
                    ? "bg-primary/12 text-primary dark:bg-primary/18"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {diag.isNative ? t("debug.platformNative") : t("debug.platformWeb")}
              </span>
              {diag.platform ? (
                <span className="rounded-full bg-muted/70 px-2.5 py-0.5 font-mono text-muted-foreground">
                  {diag.platform}
                </span>
              ) : null}
              <span className="text-muted-foreground">
                {t("debug.capabilitiesCount", { count: String(diag.nativeCapabilities.length) })}
              </span>
            </div>

            <SettingsSection title={t("debug.platform")}>
              <GroupedList inset="edge">
                <DiagnosticRow
                  label={t("debug.platformType")}
                  value={diag.isNative ? t("debug.platformNative") : t("debug.platformWeb")}
                  mono={false}
                />
                {diag.platform ? (
                  <DiagnosticRow label={t("debug.platformHost")} value={diag.platform} />
                ) : null}
                {deviceSummary ? (
                  <DiagnosticRow label={t("debug.platformDevice")} value={deviceSummary} />
                ) : null}
                {deviceInfo?.webEngine ? (
                  <DiagnosticRow
                    label={t("debug.platformWebEngine")}
                    value={deviceInfo.webEngine}
                  />
                ) : null}
                {sdkApiVersion !== undefined ? (
                  <DiagnosticRow label={t("debug.platformSdkApiVersion")} value={sdkApiVersion} />
                ) : null}
                {deviceInfo?.deviceType ? (
                  <DiagnosticRow
                    label={t("debug.platformDeviceType")}
                    value={deviceInfo.deviceType}
                  />
                ) : null}
                {deviceInfo?.abiList ? (
                  <DiagnosticRow label={t("debug.platformAbiList")} value={deviceInfo.abiList} />
                ) : null}
                <DiagnosticRow label={t("debug.platformScreen")} value={diag.screen} />
                <DiagnosticRow label={t("debug.platformViewport")} value={diag.viewport} />
                <DiagnosticRow label={t("debug.platformRoute")} value={location.href} />
                <div className="flex flex-col gap-1.5 px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t("debug.platformUserAgent")}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 rounded-lg px-2 text-xs text-muted-foreground"
                      onClick={() => void copyText(diag.userAgent)}
                    >
                      <Copy className="size-3.5" />
                      {t("debug.copy")}
                    </Button>
                  </div>
                  <span className="font-mono text-[11px] leading-relaxed break-all text-muted-foreground">
                    {diag.userAgent}
                  </span>
                </div>
              </GroupedList>
            </SettingsSection>

            <SettingsSection
              title={`${t("debug.nativeCapabilities")} (${diag.nativeCapabilities.length})`}
            >
              {diag.nativeCapabilities.length === 0 ? (
                <EmptyState icon={<Cpu />} title={t("debug.noNativeCapabilities")} />
              ) : (
                <GroupedList inset="edge">
                  {diag.nativeCapabilities.map((cap) => {
                    const key = `${cap.id}@${cap.version}`
                    const isOpen = expandedCap === key
                    return (
                      <div key={key} className="flex flex-col">
                        <button
                          type="button"
                          onClick={() => setExpandedCap(isOpen ? null : key)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
                        >
                          <span className="min-w-0 truncate font-mono text-xs font-medium text-foreground">
                            {key}
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {t("debug.methodsCount", { count: String(cap.methods.length) })}
                            </span>
                            <ChevronDown
                              className={cn(
                                "size-4 text-muted-foreground/70 transition-transform duration-200",
                                isOpen && "rotate-180"
                              )}
                            />
                          </div>
                        </button>
                        {isOpen ? (
                          <div className="flex flex-wrap gap-1.5 px-4 pb-3">
                            {cap.methods.map((method) => (
                              <span
                                key={method}
                                className="rounded-md bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                              >
                                {method}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </GroupedList>
              )}
            </SettingsSection>
          </div>

          {hasLab ? (
            <div
              role="tabpanel"
              data-debug-tab="lab"
              data-debug-panel="native-lab"
              hidden={resolvedTab !== "lab"}
              className={cn("flex flex-col gap-4", resolvedTab !== "lab" && "hidden")}
            >
              <p className="px-1 text-xs text-muted-foreground">{t("debug.capabilityLabHint")}</p>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-start">
                {labGroups.map((group) => {
                  const isGroupBusy = busyAction?.capId === group.capId
                  const groupResult = labResults[group.capId]
                  return (
                    <GroupedList key={group.capId} inset="none">
                      <div className="flex flex-col gap-3 px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <GroupedListIcon>{group.icon}</GroupedListIcon>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-[15px] leading-snug font-medium text-foreground">
                              {group.title}
                            </span>
                            <span className="truncate font-mono text-[11px] text-muted-foreground">
                              {group.capId}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {group.actions.map((action) => (
                            <Button
                              key={action.id}
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busyAction !== null}
                              className="h-8 rounded-lg px-3 text-xs font-medium"
                              onClick={() =>
                                void runLab(group.capId, action.invokeLabel, action.run)
                              }
                            >
                              {action.label}
                            </Button>
                          ))}
                        </div>
                        {isGroupBusy || groupResult ? (
                          <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {isGroupBusy ? (
                                  <Spinner className="size-3.5 shrink-0 text-primary" />
                                ) : null}
                                <span className="truncate font-mono text-[11px] font-medium text-foreground">
                                  {isGroupBusy ? busyAction.label : groupResult?.label}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {groupResult && !isGroupBusy ? (
                                  <>
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      {groupResult.durationMs}ms
                                    </span>
                                    <Badge
                                      variant={groupResult.ok ? "default" : "destructive"}
                                      className="text-[10px]"
                                    >
                                      {groupResult.ok ? t("debug.ok") : t("debug.error")}
                                    </Badge>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={t("debug.copyResult")}
                                      className="size-6 rounded-md text-muted-foreground"
                                      onClick={() => void copyText(groupResult.output)}
                                    >
                                      <Copy className="size-3" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={t("debug.clearOutput")}
                                      className="size-6 rounded-md text-muted-foreground"
                                      onClick={() => clearLabResult(group.capId)}
                                    >
                                      <Trash2 className="size-3" />
                                    </Button>
                                  </>
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">
                                    {t("debug.running")}
                                  </span>
                                )}
                              </div>
                            </div>
                            {groupResult && !isGroupBusy ? (
                              <pre className="max-h-48 overflow-auto font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap text-foreground">
                                {groupResult.output}
                              </pre>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </GroupedList>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div
            role="tabpanel"
            data-debug-tab="panels"
            hidden={resolvedTab !== "panels"}
            className={cn("flex flex-col gap-4", resolvedTab !== "panels" && "hidden")}
          >
            {extraPanels ? (
              <div className="flex flex-col gap-4">{extraPanels}</div>
            ) : (
              <EmptyState icon={<SlidersHorizontal />} title={t("debug.noPanels")} />
            )}
          </div>
        </SwipeableTabsPanels>
      </Tabs>
    </div>
  )
}
