export type UpdateChannel = "stable" | "beta" | "canary"

export interface UpdateMirror {
  readonly label: string
  readonly value: string
}

export interface UpdateApkVariant {
  readonly versionCode: number
  readonly downloadUrl: string
  /** SHA-256 (lowercase hex) of this signed ABI split. */
  readonly checksum: string
}

export interface UpdateManifestEntry {
  readonly webVersion?: string
  readonly webDownloadUrl?: string
  /** SHA-256 (lowercase hex) of the web bundle zip. */
  readonly webChecksum?: string
  /** Universal APK fields retained for updaters in already-deployed shells. */
  readonly apkVersionCode?: number
  readonly apkDownloadUrl?: string
  /** SHA-256 (lowercase hex) of the signed universal APK. */
  readonly apkChecksum?: string
  readonly hapDownloadUrl?: string
  readonly hapChecksum?: string
  readonly apkVariants?: Partial<Record<"arm64-v8a" | "armeabi-v7a", UpdateApkVariant>>
  readonly minApkVersionCode?: number
  readonly minHarmonyVersionCode?: number
  readonly releaseUrl?: string
  readonly body?: string
}

export interface UpdateManifest extends UpdateManifestEntry {
  readonly channels?: Partial<Record<UpdateChannel, UpdateManifestEntry>>
}

export type NativePackageKind = "apk" | "hap"

export type NativePackageAction = "install" | "open" | "save"

export interface NativePackageUpdate {
  readonly kind: NativePackageKind
  readonly downloadUrl: string
  readonly checksum: string
  readonly fileName?: string
  readonly mimeType?: string
}

export interface NativePackageDeliveryResult {
  readonly completed: boolean
}

export interface UpdateInfo {
  readonly available: boolean
  readonly version: string
  readonly downloadUrl: string
  readonly webChecksum: string
  readonly body: string
  readonly nativePackage: NativePackageUpdate | null
  readonly shellUpdateRequired: boolean
  readonly releaseUrl: string
}

export interface UpdateCheckOptions {
  readonly automatic?: boolean
  readonly mirror?: string
  readonly channel?: UpdateChannel
}

export interface PluginUpdateService {
  getMirrors(): readonly UpdateMirror[]
  checkForUpdate(options?: UpdateCheckOptions): Promise<UpdateInfo>
  downloadAndApply(info: UpdateInfo, onProgress?: (percent: number) => void): Promise<void>
  applyAndRestart(): Promise<void>
  resetToBuiltin(): Promise<void>
  getNativePackageActions(): readonly NativePackageAction[]
  downloadNativePackage(info: UpdateInfo, onProgress?: (percent: number) => void): Promise<void>
  deliverNativePackage(action: NativePackageAction): Promise<NativePackageDeliveryResult>
  clearNativePackageCache(): Promise<void>
}

import "@orahako/sdk"

declare module "@orahako/sdk" {
  interface OrahakoServiceMap {
    updater: PluginUpdateService
  }
}
