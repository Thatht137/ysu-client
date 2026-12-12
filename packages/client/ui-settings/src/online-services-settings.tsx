import { Link2, RefreshCw, ShieldCheck, Store } from "lucide-react"
import { GroupedList, GroupedListIcon, SettingsSection, Switch } from "@orahako/ui-primitives"
import type {
  DerivedComponentProps,
  ObservableSource,
  PluginHostPreferenceSnapshot,
  SlotComponent,
} from "@orahako/sdk"
import "./slots-declare"
import type { SettingsDictionary } from "./dictionary"

export const onlineServicesPanelChildren = {
  "settings.online-services": { kind: "list" },
} as const

export interface OnlineServicesSettingsInject {
  readonly hooks: {
    readonly preference: ObservableSource<PluginHostPreferenceSnapshot>
  }
  readonly setMarketEnabled: (enabled: boolean) => void
  readonly setUpdatesEnabled: (enabled: boolean) => void
  readonly setCloudHostingEnabled: (enabled: boolean) => void
}

export type OnlineServicesSettingsProps = DerivedComponentProps<
  Record<string, never>,
  SettingsDictionary,
  typeof onlineServicesPanelChildren,
  undefined,
  OnlineServicesSettingsInject
>

export const OnlineServicesSettingsPanel: SlotComponent<OnlineServicesSettingsProps> = (props) => {
  const { t, renderSlot } = props
  const preference = props.usePreference()

  const marketEnabled = preference.marketEnabled ?? false
  const updatesEnabled = preference.updatesEnabled !== false
  const cloudHostingEnabled = preference.cloudHostingEnabled !== false
  const diagnosticsNode = renderSlot("settings.online-services")

  const manifestItems = [
    {
      id: "market",
      title: t("onlineServicesManifestMarketTitle"),
      host: t("onlineServicesManifestMarketHost"),
      desc: t("onlineServicesManifestMarketDesc"),
    },
    {
      id: "updates",
      title: t("onlineServicesManifestUpdatesTitle"),
      host: t("onlineServicesManifestUpdatesHost"),
      desc: t("onlineServicesManifestUpdatesDesc"),
    },
    {
      id: "schedule",
      title: t("onlineServicesManifestScheduleTitle"),
      host: t("onlineServicesManifestScheduleHost"),
      desc: t("onlineServicesManifestScheduleDesc"),
    },
    {
      id: "analytics",
      title: t("onlineServicesManifestAnalyticsTitle"),
      host: t("onlineServicesManifestAnalyticsHost"),
      desc: t("onlineServicesManifestAnalyticsDesc"),
    },
  ]

  return (
    <div className="flex flex-col gap-5 md:gap-6" data-panel="online-services">
      <SettingsSection title={t("onlineServicesSectionBuiltIn")}>
        <GroupedList inset="edge" contentClassName="px-4 py-1">
          <div className="flex items-center gap-3 py-3">
            <GroupedListIcon>
              <Store className="size-4" />
            </GroupedListIcon>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] md:text-sm">{t("onlineServicesMarketTitle")}</span>
              <span className="text-xs text-muted-foreground">{t("onlineServicesMarketDesc")}</span>
            </div>
            <Switch
              checked={marketEnabled}
              onCheckedChange={props.setMarketEnabled}
              data-online-service-toggle="market"
            />
          </div>

          <div className="flex items-center gap-3 py-3">
            <GroupedListIcon>
              <RefreshCw className="size-4" />
            </GroupedListIcon>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] md:text-sm">{t("onlineServicesUpdatesTitle")}</span>
              <span className="text-xs text-muted-foreground">
                {t("onlineServicesUpdatesDesc")}
              </span>
            </div>
            <Switch
              checked={updatesEnabled}
              onCheckedChange={props.setUpdatesEnabled}
              data-online-service-toggle="updates"
            />
          </div>

          <div className="flex items-center gap-3 py-3">
            <GroupedListIcon>
              <Link2 className="size-4" />
            </GroupedListIcon>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] md:text-sm">{t("onlineServicesCloudHostingTitle")}</span>
              <span className="text-xs text-muted-foreground">
                {t("onlineServicesCloudHostingDesc")}
              </span>
            </div>
            <Switch
              checked={cloudHostingEnabled}
              onCheckedChange={props.setCloudHostingEnabled}
              data-online-service-toggle="cloud-hosting"
            />
          </div>
        </GroupedList>
      </SettingsSection>

      {diagnosticsNode !== null && (
        <SettingsSection title={t("onlineServicesSectionDiagnostics")}>
          <GroupedList inset="edge" contentClassName="px-4 py-1">
            {diagnosticsNode}
          </GroupedList>
        </SettingsSection>
      )}

      <SettingsSection title={t("onlineServicesSectionManifest")}>
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3 rounded-2xl bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>{t("onlineServicesBoundarySummary")}</p>
          </div>

          <GroupedList inset="edge">
            {manifestItems.map((item) => (
              <div key={item.id} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{item.title}</span>
                  <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {item.host}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </GroupedList>
        </div>
      </SettingsSection>
    </div>
  )
}
