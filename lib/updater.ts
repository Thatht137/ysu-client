import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { App } from "@capacitor/app";
import { registerPlugin } from "@capacitor/core";
import { clean, compare, gt, prerelease, valid } from "semver";
import { getLocalStorageItemWithFallback, STORAGE_KEYS } from "./storage/keys";
import { APP_VERSION } from "./version";

export type UpdateChannel = "stable" | "prerelease";

export interface UpdateInfo {
  available: boolean;
  version: string;
  downloadUrl: string;
  webChecksum?: string;
  body: string;
  apkUpdateAvailable: boolean;
  apkDownloadUrl: string;
  apkChecksum?: string;
}

export interface UpdateMirror {
  label: string;
  value: string;
}

interface VersionManifestEntry {
  webVersion?: string;
  webDownloadUrl?: string;
  webChecksum?: string;
  apkVersionCode?: number;
  apkDownloadUrl?: string;
  apkChecksum?: string;
  body?: string;
}

interface VersionManifest extends VersionManifestEntry {
  channels?: Partial<Record<UpdateChannel, VersionManifestEntry>>;
}

interface UpdateCandidate extends VersionManifestEntry {
  webVersion: string;
  normalizedVersion: string;
}

const REPO_API_BASE = "https://api.github.com/repos/Thatht137/ysu-client";
const REPO_RELEASES_BASE = "https://github.com/Thatht137/ysu-client/releases";
const DIST_ZIP_NAME = "dist.zip";
const VERSION_JSON_NAME = "version.json";
const LAST_CHECK_KEY = STORAGE_KEYS.lastUpdateCheck;
const LEGACY_LAST_CHECK_KEY = STORAGE_KEYS.legacyLastUpdateCheck;
const CHECK_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
export const OTA_CLEANUP_FLAG = STORAGE_KEYS.otaCleanup;
export const LEGACY_OTA_CLEANUP_FLAG = STORAGE_KEYS.legacyOtaCleanup;

export const UPDATE_MIRRORS: readonly UpdateMirror[] = [
  { label: "GitHub 直连", value: "" },
];

function normalizeVersion(version: string): string | null {
  const trimmed = version.trim();
  return valid(trimmed) ?? clean(trimmed) ?? null;
}

function normalizeChecksum(checksum: unknown): string | undefined {
  if (checksum === undefined) return undefined;
  if (typeof checksum !== "string" || !/^[0-9a-f]{64}$/i.test(checksum)) {
    throw new Error("Invalid update checksum");
  }
  return checksum.toLowerCase();
}

function isAllowedTarget(version: string, channel: UpdateChannel): boolean {
  return channel === "prerelease" || prerelease(version) === null;
}

/** Compare two semver strings. Returns true if target > current for the channel. */
export function isNewer(
  current: string,
  target: string,
  channel: UpdateChannel = "stable",
): boolean {
  const currentVersion = normalizeVersion(current);
  const targetVersion = normalizeVersion(target);
  if (!currentVersion || !targetVersion) return false;
  if (!isAllowedTarget(targetVersion, channel)) return false;
  return gt(targetVersion, currentVersion);
}

const EMPTY_RESULT: UpdateInfo = {
  available: false,
  version: "",
  downloadUrl: "",
  body: "",
  apkUpdateAvailable: false,
  apkDownloadUrl: "",
};

function applyMirror(url: string, mirrorPrefix: string): string {
  if (!mirrorPrefix || !url.startsWith("https://github.com/")) {
    return url;
  }
  return `${mirrorPrefix}${url}`;
}

function getVersionJsonUrl(tag: string, mirrorPrefix: string): string {
  return applyMirror(
    `${REPO_RELEASES_BASE}/download/${tag}/${VERSION_JSON_NAME}`,
    mirrorPrefix,
  );
}

function getDistZipUrl(tag: string, mirrorPrefix: string): string {
  return applyMirror(
    `${REPO_RELEASES_BASE}/download/${tag}/${DIST_ZIP_NAME}`,
    mirrorPrefix,
  );
}

interface ReleaseInfo {
  tag_name: string;
  prerelease: boolean;
  draft: boolean;
}

/**
 * Discover the latest release tag for the given channel via the GitHub API.
 * Returns null when no release exists for the channel (e.g. no stable yet).
 * Throws on network/HTTP errors (RATE_LIMIT, HTTP xxx) so callers can surface them.
 */
async function discoverLatestReleaseTag(
  channel: UpdateChannel,
): Promise<string | null> {
  const headers = { Accept: "application/vnd.github+json" };
  if (channel === "stable") {
    const res = await fetch(`${REPO_API_BASE}/releases/latest`, { headers });
    if (res.status === 404) return null;
    if (res.status === 403) throw new Error("RATE_LIMIT");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ReleaseInfo;
    return data.tag_name;
  }
  const res = await fetch(`${REPO_API_BASE}/releases?per_page=10`, { headers });
  if (res.status === 403) throw new Error("RATE_LIMIT");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as ReleaseInfo[];
  const filtered = data.filter((r) => !r.draft);
  return filtered[0]?.tag_name ?? null;
}

function toTopLevelEntry(data: VersionManifest): VersionManifestEntry {
  return {
    webVersion: data.webVersion,
    webDownloadUrl: data.webDownloadUrl,
    webChecksum: data.webChecksum,
    apkVersionCode: data.apkVersionCode,
    apkDownloadUrl: data.apkDownloadUrl,
    apkChecksum: data.apkChecksum,
    body: data.body,
  };
}

function getChannelCandidates(
  data: VersionManifest,
  channel: UpdateChannel,
): UpdateCandidate[] {
  const topLevel = toTopLevelEntry(data);
  const stableEntry = data.channels?.stable;
  const stable = { ...topLevel, ...stableEntry };
  if (stableEntry && stable.webDownloadUrl !== topLevel.webDownloadUrl) {
    stable.webChecksum = stableEntry.webChecksum;
  }
  if (stableEntry && stable.apkDownloadUrl !== topLevel.apkDownloadUrl) {
    stable.apkChecksum = stableEntry.apkChecksum;
  }
  const entries = channel === "stable"
    ? [stable]
    : [stable, data.channels?.prerelease];

  return entries.flatMap((entry) => {
    if (!entry?.webVersion) return [];
    const normalizedVersion = normalizeVersion(entry.webVersion);
    if (!normalizedVersion || !isAllowedTarget(normalizedVersion, channel)) {
      return [];
    }
    return [{ ...entry, webVersion: entry.webVersion, normalizedVersion }];
  });
}

function getHighestVersionCandidate(candidates: UpdateCandidate[]): UpdateCandidate | undefined {
  const sorted = [...candidates].sort((a, b) =>
    compare(a.normalizedVersion, b.normalizedVersion),
  );
  return sorted[sorted.length - 1];
}

async function getApkUpdateCandidate(
  candidates: UpdateCandidate[],
): Promise<UpdateCandidate | undefined> {
  const installed = await App.getInfo();
  const installedBuild = Number(installed.build);
  const sorted = candidates
    .filter(
      (candidate) =>
        typeof candidate.apkVersionCode === "number" &&
        candidate.apkVersionCode > installedBuild,
    )
    .sort((a, b) => (a.apkVersionCode ?? 0) - (b.apkVersionCode ?? 0));
  return sorted[sorted.length - 1];
}

/** Check for a newer version. Respects 30-min cooldown when `auto` is true. */
export async function checkForUpdate(
  auto = false,
  mirrorPrefix = "",
  channel: UpdateChannel = "stable",
): Promise<UpdateInfo> {
  if (auto) {
    const last = getLocalStorageItemWithFallback(
      `${LAST_CHECK_KEY}:${channel}`,
      `${LEGACY_LAST_CHECK_KEY}:${channel}`,
    );
    if (last && Date.now() - Number(last) < CHECK_COOLDOWN_MS) {
      return EMPTY_RESULT;
    }
  }

  try {
    const tag = await discoverLatestReleaseTag(channel);

    if (auto) {
      localStorage.setItem(`${LAST_CHECK_KEY}:${channel}`, String(Date.now()));
    }

    if (!tag) {
      // No release exists for this channel yet (e.g. no stable published).
      return EMPTY_RESULT;
    }

    const versionJsonUrl = getVersionJsonUrl(tag, mirrorPrefix);
    const res = await fetch(versionJsonUrl);

    if (res.status === 403) {
      throw new Error("RATE_LIMIT");
    }
    if (res.status === 404) {
      throw new Error("NO_RELEASE");
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json() as VersionManifest;
    const candidates = getChannelCandidates(data, channel);
    if (!candidates.length) {
      return EMPTY_RESULT;
    }

    const webUpdateCandidate = getHighestVersionCandidate(
      candidates.filter((candidate) =>
        isNewer(APP_VERSION, candidate.webVersion, channel),
      ),
    );
    const displayCandidate = webUpdateCandidate ?? getHighestVersionCandidate(candidates);
    if (!displayCandidate) {
      return EMPTY_RESULT;
    }

    const fallbackDistZipUrl = displayCandidate.webDownloadUrl
      ? ""
      : getDistZipUrl(tag, mirrorPrefix);

    const result: UpdateInfo = {
      available: Boolean(webUpdateCandidate),
      version: displayCandidate.webVersion,
      downloadUrl: displayCandidate.webDownloadUrl
        ? applyMirror(displayCandidate.webDownloadUrl, mirrorPrefix)
        : fallbackDistZipUrl,
      webChecksum: displayCandidate.webChecksum,
      body: displayCandidate.body ?? "",
      apkUpdateAvailable: false,
      apkDownloadUrl: "",
    };

    const apkUpdateCandidate = await getApkUpdateCandidate(candidates);
    if (apkUpdateCandidate) {
      result.version = apkUpdateCandidate.webVersion;
      result.body = apkUpdateCandidate.body ?? "";
      result.apkUpdateAvailable = true;
      result.apkDownloadUrl = apkUpdateCandidate.apkDownloadUrl
        ? applyMirror(apkUpdateCandidate.apkDownloadUrl, mirrorPrefix)
        : "";
      result.apkChecksum = apkUpdateCandidate.apkChecksum;
      // If APK needs update, web update is moot — force APK-only flow
      if (result.available) {
        result.available = false;
      }
    }

    return result;
  } catch (err) {
    if (auto) return EMPTY_RESULT;
    throw err;
  }
}

/** Download the update bundle and set it as the next active bundle. */
export async function downloadAndApply(
  info: UpdateInfo,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const checksum = normalizeChecksum(info.webChecksum);
  const listener = await CapacitorUpdater.addListener("download", (state) => {
    onProgress?.(state.percent);
  });

  try {
    const bundle = await CapacitorUpdater.download({
      url: info.downloadUrl,
      version: info.version,
      ...(checksum ? { checksum } : {}),
    });
    await CapacitorUpdater.next({ id: bundle.id });
    // 标记需要清理旧 OTA 版本，由下次 provider session 初始化执行
    localStorage.setItem(OTA_CLEANUP_FLAG, "1");
  } finally {
    await listener.remove();
  }
}

/** Immediately apply the pending bundle and restart the app. */
export async function applyAndRestart(): Promise<void> {
  await CapacitorUpdater.reload();
}

/** Reset to the original bundled assets (emergency rollback). */
export async function resetToBuiltin(): Promise<void> {
  await CapacitorUpdater.reset();
}

/** Open APK download URL in browser for system download & install. */
export function openApkDownload(url: string): void {
  window.open(url, "_system");
}

// ---------------------------------------------------------------------------
// In-app APK download via native YsuFile plugin
// ---------------------------------------------------------------------------

interface YsuFilePlugin {
  downloadApk(options: { url: string; fileName?: string; sha256?: string }): Promise<{ path: string }>;
  installApk(options: { path: string }): Promise<void>;
  clearDirectory(options: { path?: string }): Promise<void>;
  addListener(eventName: "downloadProgress", listener: (state: { percent: number }) => void): Promise<{ remove: () => void }>;
}

const YsuFile = registerPlugin<YsuFilePlugin>("YsuFile");

/** Path of the last successfully downloaded APK (kept in module scope). */
let lastDownloadedApkPath: string | null = null;

/** Download APK to app cache directory (with progress callback). */
export async function downloadApkInApp(
  info: UpdateInfo,
  onProgress?: (percent: number) => void,
): Promise<void> {
  lastDownloadedApkPath = null;
  if (!info.apkDownloadUrl) {
    throw new Error("No APK download URL");
  }
  const sha256 = normalizeChecksum(info.apkChecksum);

  const listener = await YsuFile.addListener("downloadProgress", (state) => {
    onProgress?.(state.percent);
  });

  try {
    const result = await YsuFile.downloadApk({
      url: info.apkDownloadUrl,
      ...(sha256 ? { sha256 } : {}),
    });
    lastDownloadedApkPath = result.path;
  } finally {
    await listener.remove();
  }
}

/** Launch system installer for the previously downloaded APK. */
export async function installDownloadedApk(): Promise<void> {
  if (!lastDownloadedApkPath) {
    throw new Error("No APK downloaded");
  }
  await YsuFile.installApk({ path: lastDownloadedApkPath });
}

/** Clear the APK cache directory. */
export async function clearApkCache(): Promise<void> {
  await YsuFile.clearDirectory({});
  lastDownloadedApkPath = null;
}
