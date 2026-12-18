import { ChevronRight, Eye, EyeOff, GraduationCap } from "lucide-react"
import {
  isProviderError,
  ProviderErrorCode,
  type GPAStats,
  type Grade,
  type QuerySnapshot,
  type SessionSnapshot,
} from "@orahako/academic-sdk"
import type { DerivedComponentProps, ObservableSource, SlotComponent } from "@orahako/sdk"
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  SectionCard,
  Skeleton,
  useIsMobile,
} from "@orahako/ui-primitives"
import type { GradesDictionary } from "./dictionary"
import {
  deriveEffectivePending,
  gradeKey,
  isGradeScored,
  normalizeGradeUser,
  resolveDisplayedGpa,
  resolvePrimaryGpa,
  type GradeGachaState,
  type GradesSettingsStoreInstance,
} from "./store"

function hasErrorCode(error: Error | null, code: ProviderErrorCode): boolean {
  if (!error) return false
  if (isProviderError(error)) return error.code === code
  return "code" in error && error.code === code
}

export interface GpaSummaryWidgetInject {
  readonly hooks: {
    readonly session: ObservableSource<SessionSnapshot>
    readonly grades: ObservableSource<QuerySnapshot<Grade[]>>
    readonly gpa: ObservableSource<QuerySnapshot<GPAStats>>
    readonly gacha: ObservableSource<GradeGachaState>
    readonly gachaHydrated: ObservableSource<boolean>
  }
}

export type GpaSummaryWidgetProps = DerivedComponentProps<
  Record<string, never>,
  GradesDictionary,
  undefined,
  GradesSettingsStoreInstance,
  GpaSummaryWidgetInject
>

export const GpaSummaryWidget: SlotComponent<GpaSummaryWidgetProps> = (props) => {
  const { t, useStore, actions } = props
  const session = props.useSession()
  const gradesQuery = props.useGrades()
  const query = props.useGpa()
  const gachaState = props.useGacha()
  const gachaHydrated = props.useGachaHydrated()
  const compact = useIsMobile()
  const visible = useStore((state) => state.gpaVisible)
  const gpaDisplayMode = useStore((state) => state.gpaDisplayMode)
  const gachaEnabled = useStore((state) => state.gradeGachaEnabled)

  const user = normalizeGradeUser(session.username)
  const hasBaseline = Object.prototype.hasOwnProperty.call(gachaState.revealedByUser, user)
  const effectivePending = deriveEffectivePending(
    gachaState,
    session.username,
    gradesQuery.data ?? [],
    gachaEnabled,
    gachaHydrated
  )
  const gradesPending =
    gradesQuery.isLoading ||
    gradesQuery.isRefreshing ||
    (gradesQuery.data === undefined && gradesQuery.error === null)
  const data = resolveDisplayedGpa({
    liveGpa: query.data,
    revealedGpa: gachaState.revealedGpaByUser[user],
    gachaEnabled,
    gachaHydrated,
    hasBaseline,
    hasUnrevealedGrades: effectivePending.length > 0,
    gradesPending,
  })
  const primaryGpa = resolvePrimaryGpa(data, gpaDisplayMode)
  const gpaLabelKey = primaryGpa.mode === "highest" ? "grades.gpaHighest" : "grades.gpaInitial"
  const gpa = primaryGpa.text ?? "-"
  const weightedAvg = data?.weightedAvg ?? data?.numericWeightedAvg ?? "-"
  const arithmeticAvg = data?.arithmeticAvg ?? data?.numericArithmeticAvg ?? "-"

  return (
    <button
      type="button"
      data-overview-gpa-summary={compact ? "compact" : "inline"}
      data-overview-summary-item=""
      onClick={actions.toggleGpaVisible}
      aria-label={t("gpa.toggleVisibility")}
      aria-pressed={visible}
      title={
        !compact && data !== undefined
          ? `${t("grades.weightedAvg")} ${visible ? weightedAvg : "***"} · ${t("grades.arithmeticAvg")} ${visible ? arithmeticAvg : "***"}`
          : undefined
      }
      className="flex w-full min-w-0 flex-col gap-0.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-70"
    >
      {data === undefined && (query.isLoading || (gachaEnabled && !gachaHydrated)) ? (
        <Skeleton
          className={compact ? "h-5 w-12" : "h-6 w-14"}
          aria-label={t("widgets.recentGrades.loading")}
        />
      ) : data === undefined ? (
        <span className="text-sm text-muted-foreground">{t("widgets.gpaSummary.unavailable")}</span>
      ) : (
        <span
          className={
            compact
              ? "text-[15px] leading-snug font-semibold text-foreground tabular-nums"
              : "text-lg leading-snug font-semibold text-foreground tabular-nums"
          }
        >
          {visible ? gpa : "***"}
        </span>
      )}
      <span
        data-overview-summary-label=""
        className="flex items-center gap-1 text-xs text-muted-foreground"
      >
        <span className="truncate">{t(gpaLabelKey)}</span>
        {visible ? <EyeOff className="size-3 shrink-0" /> : <Eye className="size-3 shrink-0" />}
      </span>
    </button>
  )
}

export interface RecentGradesWidgetInject {
  readonly hooks: {
    readonly session: ObservableSource<SessionSnapshot>
    readonly grades: ObservableSource<QuerySnapshot<Grade[]>>
    readonly gpa: ObservableSource<QuerySnapshot<GPAStats>>
    readonly gacha: ObservableSource<GradeGachaState>
    readonly gachaHydrated: ObservableSource<boolean>
  }
  readonly openGrades: () => void
}

export type RecentGradesWidgetProps = DerivedComponentProps<
  Record<string, never>,
  GradesDictionary,
  undefined,
  GradesSettingsStoreInstance,
  RecentGradesWidgetInject
>

export const RecentGradesWidget: SlotComponent<RecentGradesWidgetProps> = (props) => {
  const { t, useStore, actions } = props
  const session = props.useSession()
  const gradesQuery = props.useGrades()
  const gpaQuery = props.useGpa()
  const gachaState = props.useGacha()
  const gachaHydrated = props.useGachaHydrated()

  const gpaVisible = useStore((s) => s.gpaVisible)
  const gpaDisplayMode = useStore((s) => s.gpaDisplayMode)
  const gachaEnabled = useStore((s) => s.gradeGachaEnabled)

  const user = normalizeGradeUser(session.username)
  const hasBaseline = Object.prototype.hasOwnProperty.call(gachaState.revealedByUser, user)
  const allGrades = gradesQuery.data ?? []
  const effectivePending = deriveEffectivePending(
    gachaState,
    session.username,
    allGrades,
    gachaEnabled,
    gachaHydrated
  )
  const gradesPending =
    gradesQuery.isLoading ||
    gradesQuery.isRefreshing ||
    (gradesQuery.data === undefined && gradesQuery.error === null)
  const displayedGpa = resolveDisplayedGpa({
    liveGpa: gpaQuery.data,
    revealedGpa: gachaState.revealedGpaByUser[user],
    gachaEnabled,
    gachaHydrated,
    hasBaseline,
    hasUnrevealedGrades: effectivePending.length > 0,
    gradesPending,
  })
  const primaryGpa = resolvePrimaryGpa(displayedGpa, gpaDisplayMode)

  const pendingKeys = new Set(effectivePending.map((item) => item.key))
  const visibleGrades = gachaEnabled
    ? allGrades.filter((grade) => !pendingKeys.has(gradeKey(grade)))
    : allGrades
  const recentScored = visibleGrades.filter(isGradeScored).slice(0, 4)

  const error = gradesQuery.error
  const authExpired =
    hasErrorCode(error, ProviderErrorCode.AUTH_SESSION_EXPIRED) ||
    hasErrorCode(error, ProviderErrorCode.AUTH_REQUIRED)
  const unsupported = hasErrorCode(error, ProviderErrorCode.FEATURE_NOT_SUPPORTED)

  return (
    <SectionCard
      data-overview-recent-grades=""
      title={t("widgets.recentGrades.title")}
      icon={<GraduationCap className="size-4 text-muted-foreground" />}
      action={
        <div className="flex items-center gap-1">
          {primaryGpa.text && (
            <button
              type="button"
              onClick={() => actions.toggleGpaVisible()}
              aria-label={t("gpa.toggleVisibility")}
              className="flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-foreground/[0.06] transition-colors hover:bg-muted"
            >
              <span className="font-medium text-foreground tabular-nums">
                GPA {gpaVisible ? primaryGpa.text : "***"}
              </span>
              {gpaVisible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
            </button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("widgets.recentGrades.openAll")}
            onClick={props.openGrades}
            className="size-6"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      }
    >
      {gradesQuery.data === undefined && gradesQuery.isLoading ? (
        <div className="flex flex-col gap-2" aria-label={t("widgets.recentGrades.loading")}>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {error && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center gap-2">
                <span>
                  {t(
                    unsupported
                      ? "widgets.recentGrades.unsupported"
                      : authExpired
                        ? "widgets.recentGrades.sessionExpired"
                        : gradesQuery.isStale || gradesQuery.data !== undefined
                          ? "widgets.recentGrades.stale"
                          : "widgets.recentGrades.failed"
                  )}
                </span>
                {!unsupported && !authExpired && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={gradesQuery.isRefreshing}
                    onClick={() => void gradesQuery.refresh()}
                  >
                    {t("widgets.recentGrades.retry")}
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}

          {gradesQuery.data !== undefined && recentScored.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("widgets.recentGrades.empty")}</p>
          )}

          {recentScored.length > 0 && (
            <div className="flex flex-col divide-y divide-border/70">
              {recentScored.map((grade, index) => (
                <button
                  key={`${gradeKey(grade)}-${index}`}
                  type="button"
                  onClick={props.openGrades}
                  className="flex w-full items-center justify-between gap-3 py-3.5 text-left outline-none first:pt-0 last:pb-0 hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">{grade.courseName}</span>
                    <span className="text-xs text-muted-foreground">
                      {[
                        grade.semester,
                        grade.credit ? `${t("grades.table.credit")} ${grade.credit}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {grade.score || grade.gradeLevel || "-"}
                    </span>
                    <Badge
                      variant={grade.isPass ? "secondary" : "destructive"}
                      className="text-[10px]"
                    >
                      {grade.isPass ? t("grades.table.pass") : t("grades.table.fail")}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          )}

          {gradesQuery.isStale && !error && (
            <p role="status" className="text-xs text-muted-foreground">
              {t("widgets.recentGrades.stale")}
            </p>
          )}
        </div>
      )}
    </SectionCard>
  )
}
