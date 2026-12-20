import { academicBundle } from "@orahako/bundle-academic"
import { platformBundle } from "@orahako/bundle-platform"
import { ysuBundle } from "@orahako/bundle-ysu"
import { composeBundles, type CompositionLayer, type CompositionSource } from "@orahako/sdk"
import { appIdentity } from "./identity"
import { createDefaultPlugins } from "./plugins"

const appVersion = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0"
// 插件按上游宿主版本判断兼容性。
const hostVersion = "0.15.0-canary.39"
const appBuild = process.env.NEXT_PUBLIC_APP_BUILD ?? "dev"
const basePath = process.env.NEXT_PUBLIC_APP_BASE_PATH ?? ""
const marketUrl = ysuBundle.market.indexUrl
const { name: appName, nameEn: appNameEn, deepLinkScheme } = appIdentity
const repo = "Thatht137/ysu-client"
const repoUrl = `https://github.com/${repo}`
const schools = [{ id: "ysu", name: "燕山大学", nameEn: "Yanshan University" }] as const

export type DeploymentTarget = "native" | "pwa"

export const PWA_DEPLOYMENT = "pwa"

/** Web PWA deployment builds set this build-time marker (`APP_DEPLOYMENT=pwa`). */
export function resolveDeploymentTarget(
  configured: string | undefined = process.env.NEXT_PUBLIC_APP_DEPLOYMENT
): DeploymentTarget {
  return configured === PWA_DEPLOYMENT ? PWA_DEPLOYMENT : "native"
}

export interface DefaultCompositionOptions {
  readonly deployment?: DeploymentTarget
}

const deployment: CompositionLayer = {
  id: "orahako.default.deployment",
  plugins: [
    { id: "orahako.runtime.installer", config: { marketUrl, appVersion: hostVersion } },
    { id: "orahako.runtime.router", config: { basePath } },
    { id: "orahako.runtime.navigation", config: { fallbackHref: "/" } },
    {
      id: "orahako.updater",
      config: {
        currentVersion: appVersion,
        githubRepo: repo,
        mirrors: [{ label: "GitHub 直连", value: "" }],
        mirrorableOrigins: ["https://github.com"],
        basePath,
        enableServiceWorker: process.env.NODE_ENV === "production",
        releaseTagUrlTemplate: `${repoUrl}/releases/tag/v{version}`,
      },
    },
    { id: "orahako.runtime.native-lifecycle", config: { deepLinkScheme } },
    { id: "orahako.shell", config: { appName, appNameEn, appIconUrl: `${basePath}/icon.svg` } },
    {
      id: "orahako.profile",
      config: {
        appName,
        appNameEn,
        copyright: `© ${new Date().getFullYear()} Thatht137`,
        appVersion,
        appBuild,
        repoUrl,
        repoLabel: repo,
        license: "GPL-3.0",
        iconUrl: `${basePath}/icon.svg`,
      },
    },
    {
      id: "orahako.auth-ui",
      config: { defaultLanding: academicBundle.defaults.landing },
    },
    {
      id: "orahako.onboarding",
      config: {
        marketUrl,
        schools: schools.map(({ id, name, nameEn }) => ({
          id,
          name,
          nameEn,
          ...(id === ysuBundle.defaults.schoolId ? { builtin: true } : {}),
        })),
      },
    },
  ],
}

const pwaLayer: CompositionLayer = {
  id: "orahako.default.pwa",
  plugins: [
    {
      insert: [{ id: "orahako.edge-proxy", config: {}, protected: true }],
    },
  ],
}

export function createDefaultCompositionSource(
  options: DefaultCompositionOptions = {}
): CompositionSource {
  const deploymentTarget = options.deployment ?? resolveDeploymentTarget()
  const pwa = deploymentTarget === PWA_DEPLOYMENT
  return {
    appVersion: hostVersion,
    appBuild,
    composition: composeBundles(
      "orahako.default",
      [platformBundle, academicBundle, ysuBundle],
      pwa ? [deployment, pwaLayer] : [deployment]
    ),
    plugins: createDefaultPlugins({ edgeProxy: pwa }),
  }
}

export const defaultCompositionSource = createDefaultCompositionSource()
