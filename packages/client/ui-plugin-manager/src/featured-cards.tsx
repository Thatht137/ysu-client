import { useState, type ReactNode } from "react"
import semver from "semver"
import {
  selectCompatibleRelease,
  type MarketplacePlugin,
  type PluginLocale,
  type PluginPlatform,
  type TranslationKeyOf,
} from "@orahako/sdk"
import { Button, cn, Spinner } from "@orahako/ui-primitives"
import type { PluginsDictionary } from "./dictionary"
import { resolveLocalizedMarketText, type ResolvedFeaturedItem } from "./market-helpers"

type TranslateFn = (
  key: TranslationKeyOf<PluginsDictionary>,
  params?: Record<string, string | number>
) => string

export interface FeaturedPluginInstalledState {
  readonly version: string
  readonly status: string
}

export interface FeaturedSpotlightSectionProps {
  readonly items: readonly ResolvedFeaturedItem[]
  readonly locale: PluginLocale
  readonly appVersion: string
  readonly platform: PluginPlatform
  readonly nativeCapabilities: readonly string[]
  readonly installedById: ReadonlyMap<string, FeaturedPluginInstalledState>
  readonly installing: readonly string[]
  readonly busyId: string | null
  readonly locked: boolean
  readonly t: TranslateFn
  readonly renderIcon: (plugin: MarketplacePlugin) => ReactNode
  readonly onOpenPluginDetail?: (id: string) => void
  readonly onInstallRelease: (plugin: MarketplacePlugin, isUpdate: boolean) => void
}

interface FeaturedSpotlightCardProps {
  readonly entry: ResolvedFeaturedItem
  readonly single: boolean
  readonly locale: PluginLocale
  readonly appVersion: string
  readonly platform: PluginPlatform
  readonly nativeCapabilities: readonly string[]
  readonly installed?: FeaturedPluginInstalledState
  readonly isInstalling: boolean
  readonly locked: boolean
  readonly t: TranslateFn
  readonly icon: ReactNode
  readonly onOpenPluginDetail?: (id: string) => void
  readonly onInstallRelease: (plugin: MarketplacePlugin, isUpdate: boolean) => void
}

function FeaturedSpotlightCard({
  entry,
  single,
  locale,
  appVersion,
  platform,
  nativeCapabilities,
  installed,
  isInstalling,
  locked,
  t,
  icon,
  onOpenPluginDetail,
  onInstallRelease,
}: FeaturedSpotlightCardProps) {
  const { item, plugin } = entry
  const [coverFailed, setCoverFailed] = useState(false)
  const showCover = Boolean(item.coverImage) && !coverFailed

  const eyebrow = resolveLocalizedMarketText(item.eyebrow, locale)
  const headline = resolveLocalizedMarketText(item.title, locale) ?? plugin.name
  const tagline = resolveLocalizedMarketText(item.tagline, locale) ?? plugin.summary

  const release = selectCompatibleRelease(plugin, appVersion, platform, nativeCapabilities)
  const hasUpdate = Boolean(
    installed && release && !plugin.withdrawn && semver.gt(release.version, installed.version)
  )
  const isInstalledCurrent = Boolean(installed && !hasUpdate)
  const actionDisabled = locked || Boolean(plugin.withdrawn) || isInstalledCurrent

  const actionLabel = t(
    isInstalling
      ? hasUpdate
        ? "updating"
        : "installing"
      : hasUpdate
        ? "update"
        : installed
          ? "installedBadge"
          : "install"
  )

  return (
    <article
      data-market-featured-card={item.id}
      data-featured-plugin={plugin.id}
      className={cn(
        "group relative flex flex-col justify-end overflow-hidden rounded-[22px] bg-zinc-900 shadow-sm ring-1 ring-black/6 transition-transform duration-300 ease-out active:scale-[0.985] dark:ring-white/10",
        single
          ? "aspect-[16/10] w-full sm:aspect-[16/9] md:aspect-auto md:h-[296px]"
          : "aspect-[16/10] w-[88%] max-w-[360px] shrink-0 snap-start md:aspect-auto md:h-[256px] md:w-auto md:max-w-none"
      )}
    >
      {showCover ? (
        // eslint-disable-next-line @next/next/no-img-element -- external/local cover images inside package cannot use next/image
        <img
          src={item.coverImage}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setCoverFailed(true)}
          className="absolute inset-0 size-full object-cover object-center transition-transform duration-500 ease-out md:group-hover:scale-[1.02]"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-primary/85 via-primary/65 to-emerald-700/85 dark:from-primary/55 dark:via-emerald-800/75 dark:to-zinc-900"
        />
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/28 to-black/8"
      />

      <button
        type="button"
        data-market-featured-open={plugin.id}
        aria-label={headline}
        onClick={() => onOpenPluginDetail?.(plugin.id)}
        className="absolute inset-0 z-10 cursor-pointer focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none focus-visible:ring-inset"
      />

      <div className="pointer-events-none relative z-20 flex flex-col gap-1 px-4 pt-10 pb-3.5 sm:px-5 sm:pb-4">
        {eyebrow && (
          <span className="text-[11px] font-medium tracking-wide text-white/80">{eyebrow}</span>
        )}
        <h3 className="line-clamp-1 text-xl leading-tight font-semibold tracking-tight text-white drop-shadow-xs sm:text-2xl">
          {headline}
        </h3>
        {tagline && (
          <p className="line-clamp-2 max-w-[38ch] text-xs leading-relaxed text-white/85 sm:text-[13px]">
            {tagline}
          </p>
        )}
      </div>

      <div className="pointer-events-none relative z-20 flex items-center gap-3 border-t border-white/14 bg-black/32 px-4 py-2.5 backdrop-blur-md sm:px-5">
        <div className="shrink-0 overflow-hidden rounded-xl bg-white/14 ring-1 ring-white/18">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] leading-snug font-medium text-white">
            {plugin.name}
          </div>
          {plugin.author && (
            <div className="truncate font-mono text-[11px] text-white/72">{plugin.author}</div>
          )}
        </div>
        <div className="pointer-events-auto shrink-0">
          <Button
            size="sm"
            variant="ghost"
            disabled={actionDisabled}
            data-market-featured-action={plugin.id}
            onClick={(event) => {
              event.stopPropagation()
              onInstallRelease(plugin, hasUpdate)
            }}
            className={cn(
              "h-7 rounded-full px-3.5 text-xs font-medium",
              isInstalledCurrent
                ? "bg-white/18 text-white/85 hover:bg-white/22 disabled:opacity-80"
                : "bg-white text-zinc-900 shadow-xs hover:bg-white/92 hover:text-zinc-900"
            )}
          >
            {isInstalling && <Spinner data-icon="inline-start" />}
            {actionLabel}
          </Button>
        </div>
      </div>
    </article>
  )
}

export function FeaturedSpotlightSection({
  items,
  locale,
  appVersion,
  platform,
  nativeCapabilities,
  installedById,
  installing,
  busyId,
  locked,
  t,
  renderIcon,
  onOpenPluginDetail,
  onInstallRelease,
}: FeaturedSpotlightSectionProps) {
  if (items.length === 0) return null
  const single = items.length === 1

  return (
    <section
      aria-label={t("marketDiscoverFeatured")}
      data-market-featured=""
      className={cn(
        single
          ? "w-full"
          : "-mx-1 flex touch-auto snap-x snap-mandatory [scrollbar-width:none] gap-3 overflow-x-auto px-1 py-0.5 md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:px-0 md:py-0 [&::-webkit-scrollbar]:hidden"
      )}
      {...(!single ? { "data-swipe-ignore": "" } : {})}
    >
      {items.map((entry) => {
        const installed = installedById.get(entry.plugin.id)
        const isInstalling = installing.includes(entry.plugin.id) || busyId === entry.plugin.id
        return (
          <FeaturedSpotlightCard
            key={entry.item.id}
            entry={entry}
            single={single}
            locale={locale}
            appVersion={appVersion}
            platform={platform}
            nativeCapabilities={nativeCapabilities}
            installed={installed}
            isInstalling={isInstalling}
            locked={locked}
            t={t}
            icon={renderIcon(entry.plugin)}
            onOpenPluginDetail={onOpenPluginDetail}
            onInstallRelease={onInstallRelease}
          />
        )
      })}
    </section>
  )
}
