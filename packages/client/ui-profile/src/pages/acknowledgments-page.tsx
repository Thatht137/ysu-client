import { useEffect, useMemo, useState } from "react"
import {
  ChevronDown,
  CircleAlert,
  ExternalLink,
  FileQuestion,
  FileText,
  PackageOpen,
  Search,
  SearchX,
} from "lucide-react"
import {
  Button,
  EmptyState,
  GroupedList,
  GroupedListIcon,
  Input,
  LoadingCards,
  cn,
} from "@orahako/ui-primitives"
import type { DerivedComponentProps, SlotComponent } from "@orahako/sdk"
import type { ProfileDictionary } from "../dictionary"

export interface OssNoticeText {
  readonly name: string
  readonly text: string
}

export interface OssNoticePackage {
  readonly name: string
  readonly version: string
  readonly license: string
  readonly url?: string
  readonly author?: string
  readonly texts: readonly OssNoticeText[]
}

export interface OssNoticesDocument {
  readonly generatedAt: string
  readonly packages: readonly OssNoticePackage[]
}

export interface AcknowledgmentsPageInject {
  readonly loadNotices: () => Promise<OssNoticesDocument | null>
}

export type AcknowledgmentsPageProps = DerivedComponentProps<
  Record<string, never>,
  ProfileDictionary,
  undefined,
  undefined,
  AcknowledgmentsPageInject
>

type LoadState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly document: OssNoticesDocument }
  | { readonly status: "missing" }
  | { readonly status: "error" }

const EMPTY_PACKAGES: readonly OssNoticePackage[] = []

export const AcknowledgmentsPage: SlotComponent<AcknowledgmentsPageProps> = (props) => {
  const { t, loadNotices } = props
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" })
  const [retryVersion, setRetryVersion] = useState(0)
  const [query, setQuery] = useState("")
  const [expandedKey, setExpandedKey] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoadState({ status: "loading" })
    setExpandedKey(null)
    void loadNotices()
      .then((document) => {
        if (!active) return
        setLoadState(document ? { status: "ready", document } : { status: "missing" })
      })
      .catch(() => {
        if (active) setLoadState({ status: "error" })
      })
    return () => {
      active = false
    }
  }, [loadNotices, retryVersion])

  const packages = loadState.status === "ready" ? loadState.document.packages : EMPTY_PACKAGES
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const filteredPackages = useMemo(() => {
    if (!normalizedQuery) return packages
    return packages.filter(
      (pkg) =>
        pkg.name.toLocaleLowerCase().includes(normalizedQuery) ||
        pkg.license.toLocaleLowerCase().includes(normalizedQuery)
    )
  }, [normalizedQuery, packages])

  const countLabel = normalizedQuery
    ? t("acknowledgments.filteredCount", {
        shown: filteredPackages.length,
        total: packages.length,
      })
    : t("acknowledgments.packageCount", { count: packages.length })

  function renderReadyContent() {
    if (packages.length === 0) {
      return (
        <div data-oss-empty="">
          <EmptyState
            icon={<PackageOpen />}
            title={t("acknowledgments.emptyTitle")}
            description={t("acknowledgments.emptyDescription")}
          />
        </div>
      )
    }

    return (
      <>
        <div className="flex items-center justify-between gap-3 px-1">
          <span className="text-sm text-muted-foreground" data-oss-count="">
            {countLabel}
          </span>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("acknowledgments.searchPlaceholder")}
            aria-label={t("acknowledgments.searchPlaceholder")}
            className="h-10 pr-3 pl-9"
            data-oss-search=""
          />
        </div>

        {filteredPackages.length === 0 ? (
          <div data-oss-empty-search="">
            <EmptyState
              icon={<SearchX />}
              title={t("acknowledgments.noResultsTitle")}
              description={t("acknowledgments.noResultsDescription")}
              action={
                <Button type="button" variant="outline" onClick={() => setQuery("")}>
                  {t("acknowledgments.clearSearch")}
                </Button>
              }
            />
          </div>
        ) : (
          <GroupedList inset="icon" data-oss-list="">
            {filteredPackages.map((pkg, index) => {
              const packageKey = `${pkg.name}@${pkg.version}`
              const expanded = expandedKey === packageKey
              const detailsId = `oss-notice-${index}`
              return (
                <div key={packageKey}>
                  <button
                    type="button"
                    onClick={() => setExpandedKey(expanded ? null : packageKey)}
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    aria-label={t("acknowledgments.viewLicense", { name: pkg.name })}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
                    data-oss-package={pkg.name}
                  >
                    <GroupedListIcon>
                      <FileText className="size-4" />
                    </GroupedListIcon>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] leading-snug font-medium break-words text-foreground">
                        {pkg.name}
                      </span>
                      <span className="text-xs break-words text-muted-foreground">
                        {pkg.version} · {pkg.license}
                      </span>
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground/70 transition-transform",
                        expanded && "rotate-180"
                      )}
                    />
                  </button>
                  {expanded && (
                    <div
                      id={detailsId}
                      className="flex flex-col gap-3 bg-muted/35 px-4 py-4"
                      data-oss-license={pkg.name}
                    >
                      {(pkg.author || pkg.url) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                          {pkg.author && (
                            <span className="break-words">
                              {t("acknowledgments.author")}: {pkg.author}
                            </span>
                          )}
                          {pkg.url && (
                            <a
                              href={pkg.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                            >
                              {t("acknowledgments.projectHomepage")}
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                      )}
                      {pkg.texts.map((licenseText, textIndex) => (
                        <section
                          key={`${licenseText.name}-${textIndex}`}
                          className="flex flex-col gap-2"
                        >
                          <h3 className="text-xs font-medium break-words text-muted-foreground">
                            {licenseText.name}
                          </h3>
                          <pre className="font-mono text-xs leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap text-foreground">
                            {licenseText.text}
                          </pre>
                        </section>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </GroupedList>
        )}
      </>
    )
  }

  function renderContent() {
    switch (loadState.status) {
      case "loading":
        return <LoadingCards count={4} className="h-20" />
      case "missing":
        return (
          <div data-oss-missing="">
            <EmptyState
              icon={<FileQuestion />}
              title={t("acknowledgments.missingTitle")}
              description={t("acknowledgments.missingDescription")}
            />
          </div>
        )
      case "error":
        return (
          <div data-oss-error="">
            <EmptyState
              icon={<CircleAlert />}
              title={t("acknowledgments.errorTitle")}
              description={t("acknowledgments.errorDescription")}
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRetryVersion((version) => version + 1)}
                >
                  {t("acknowledgments.retry")}
                </Button>
              }
            />
          </div>
        )
      case "ready":
        return renderReadyContent()
    }
  }

  return (
    <div
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4"
      data-page="acknowledgments"
    >
      {renderContent()}
    </div>
  )
}
