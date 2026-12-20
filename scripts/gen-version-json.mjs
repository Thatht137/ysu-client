// 生成 OTA 元数据和版本公告。
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const {
  RELEASE_VERSION,
  RELEASE_NAME,
  VERSION_CODE,
  CHANNEL,
} = process.env;

if (!RELEASE_VERSION || !RELEASE_NAME || !VERSION_CODE || !CHANNEL) {
  console.error("Missing env: RELEASE_VERSION, RELEASE_NAME, VERSION_CODE, CHANNEL");
  process.exit(1);
}

const REPO_RELEASES_BASE = "https://github.com/Thatht137/ysu-client/releases";
const tagUrl = `${REPO_RELEASES_BASE}/download/${RELEASE_NAME}`;
const apkFile = `FightingClub-${RELEASE_NAME}.apk`;
const apkUrl = `${tagUrl}/${apkFile}`;
const distUrl = `${tagUrl}/dist.zip`;
const changelog = readFileSync("CHANGELOG.md", "utf8");
const heading = `## ${RELEASE_VERSION}`;
const sectionStart = changelog.indexOf(heading);
const contentStart = sectionStart < 0 ? -1 : sectionStart + heading.length;
const nextSection = contentStart < 0 ? -1 : changelog.indexOf("\n## ", contentStart);
const body =
  contentStart < 0
    ? `Fighting Club ${RELEASE_VERSION}`
    : changelog.slice(contentStart, nextSection < 0 ? undefined : nextSection).trim();

async function sha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

const entry = {
  webVersion: RELEASE_VERSION,
  webDownloadUrl: distUrl,
  webChecksum: await sha256("release-assets/dist.zip"),
  apkVersionCode: Number(VERSION_CODE),
  minApkVersionCode: Number(VERSION_CODE),
  releaseUrl: `${REPO_RELEASES_BASE}/tag/${RELEASE_NAME}`,
  apkDownloadUrl: apkUrl,
  apkChecksum: await sha256(`release-assets/${apkFile}`),
  body,
};

const manifest = {
  ...entry,
  channels:
    CHANNEL === "stable"
      ? { stable: { ...entry, body } }
      : { prerelease: { ...entry, body } },
};

mkdirSync("release-assets", { recursive: true });
writeFileSync("release-assets/version.json", JSON.stringify(manifest, null, 2) + "\n");
writeFileSync(
  "release-assets/release-notes.md",
  [
    `## Fighting Club ${RELEASE_VERSION}`,
    "",
    body,
    "",
    "### 下载说明",
    "",
    `- **FightingClub-${RELEASE_NAME}.apk**：Android 安装包`,
    "- **dist.zip**：应用内 OTA 更新包",
    "- **version.json**：应用内更新元数据",
    "",
    `Channel: \`${CHANNEL}\` · versionCode: \`${VERSION_CODE}\``,
    "",
  ].join("\n"),
);
console.log("version.json:");
console.log(JSON.stringify(manifest, null, 2));
