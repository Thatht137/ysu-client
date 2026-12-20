export type AnnouncementLevel = "info" | "warning" | "critical"

export interface AnnouncementAction {
  readonly label: string
  readonly route: string
  readonly params?: Readonly<Record<string, string>>
  readonly dismissOnClick?: boolean
}

export interface PluginAnnouncement {
  readonly id: string
  readonly title: string
  readonly content: string
  readonly level: AnnouncementLevel
  readonly publishedAt?: string
  readonly expireAt?: string
  readonly action?: AnnouncementAction
}

export interface AnnouncementCheckOptions {
  readonly signal?: AbortSignal
}

export interface PluginAnnouncementService {
  readonly endpoint: string | null
  check(options?: AnnouncementCheckOptions): Promise<PluginAnnouncement | null>
  dismiss(id: string): void
}

import "@orahako/sdk"

declare module "@orahako/sdk" {
  interface OrahakoServiceMap {
    announcement: PluginAnnouncementService
  }
}
