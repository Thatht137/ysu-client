import { useState } from "react"
import { Globe, ShieldAlert, X } from "lucide-react"
import type { DerivedComponentProps, ObservableSource, SlotComponent } from "@orahako/sdk"
import {
  Button,
  cn,
  ResponsiveModal,
  ResponsiveModalBody,
  ResponsiveModalContent,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@orahako/ui-primitives"
import type { EdgeProxyDictionary } from "./dictionary"
import { EdgeProxyForm, type EdgeProxyVerifyResult } from "./form"
import type { EdgeProxyStore } from "./store"

export interface EdgeProxyOnboardingOwner {
  readonly preview: boolean
  readonly next: () => void
  readonly skip: () => void
}

export interface EdgeProxyCommonInject {
  readonly builtinEndpoint: string
  readonly docsUrl: string
  readonly verifyProxy: (endpoint: string, token: string) => Promise<EdgeProxyVerifyResult>
}

export interface EdgeProxyBannerInject {
  readonly openSettings: () => void
}

export interface EdgeProxyLoginOwner {
  readonly schoolId: string | null
  readonly disabled: boolean
}

export interface EdgeProxyLoginInject extends EdgeProxyCommonInject {
  readonly hooks: {
    readonly hydrated: ObservableSource<boolean>
  }
}

export type EdgeProxyOnboardingProps = DerivedComponentProps<
  EdgeProxyOnboardingOwner,
  EdgeProxyDictionary,
  undefined,
  EdgeProxyStore,
  EdgeProxyCommonInject
>

export const EdgeProxyOnboardingStep: SlotComponent<EdgeProxyOnboardingProps> = (props) => {
  const { t, useStore, actions, preview, next, skip, builtinEndpoint, docsUrl, verifyProxy } = props
  const mode = useStore((state) => state.mode)
  const endpoint = useStore((state) => state.endpoint)
  const token = useStore((state) => state.token)
  const lastAuthError = useStore((state) => state.lastAuthError)

  return (
    <EdgeProxyForm
      variant="onboarding"
      t={t}
      initialMode={mode}
      initialEndpoint={endpoint}
      initialToken={token}
      lastAuthError={lastAuthError}
      builtinEndpoint={builtinEndpoint}
      docsUrl={docsUrl}
      preview={preview}
      verifyProxy={verifyProxy}
      onSave={(payload) => actions.saveConfig(payload)}
      onSuccess={next}
      onSkip={skip}
    />
  )
}

export type EdgeProxySettingsProps = DerivedComponentProps<
  Record<string, never>,
  EdgeProxyDictionary,
  undefined,
  EdgeProxyStore,
  EdgeProxyCommonInject
>

export const EdgeProxySettings: SlotComponent<EdgeProxySettingsProps> = (props) => {
  const { t, useStore, actions, builtinEndpoint, docsUrl, verifyProxy } = props
  const mode = useStore((state) => state.mode)
  const endpoint = useStore((state) => state.endpoint)
  const token = useStore((state) => state.token)
  const lastAuthError = useStore((state) => state.lastAuthError)

  return (
    <div className="rounded-2xl bg-card p-5 shadow-xs">
      <EdgeProxyForm
        variant="settings"
        t={t}
        initialMode={mode}
        initialEndpoint={endpoint}
        initialToken={token}
        lastAuthError={lastAuthError}
        builtinEndpoint={builtinEndpoint}
        docsUrl={docsUrl}
        verifyProxy={verifyProxy}
        onSave={(payload) => actions.saveConfig(payload)}
        onClear={() => actions.clearConfig()}
      />
    </div>
  )
}

export type EdgeProxyAuthBannerProps = DerivedComponentProps<
  Record<string, never>,
  EdgeProxyDictionary,
  undefined,
  EdgeProxyStore,
  EdgeProxyBannerInject
>

export const EdgeProxyAuthBanner: SlotComponent<EdgeProxyAuthBannerProps> = (props) => {
  const { t, useStore, actions, openSettings } = props
  const lastAuthError = useStore((state) => state.lastAuthError)

  if (!lastAuthError) return null

  return (
    <div
      role="alert"
      data-edge-proxy-auth-banner=""
      className="mx-auto mb-3 flex w-full max-w-4xl items-center justify-between gap-3 rounded-2xl bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <ShieldAlert className="size-4 shrink-0" />
        <div className="min-w-0">
          <p className="leading-snug font-medium">{t("bannerAuthTitle")}</p>
          <p className="truncate text-xs opacity-90">{t("bannerAuthDesc")}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={openSettings}
          className="h-8 rounded-lg border-destructive/30 bg-background/80 text-destructive hover:bg-destructive/10"
        >
          {t("bannerConfigureAction")}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={t("bannerDismiss")}
          onClick={() => actions.clearAuthError()}
          className="size-8 rounded-lg text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
        >
          <X className="size-4" />
        </Button>
      </div>
    </div>
  )
}

export type EdgeProxyLoginActionProps = DerivedComponentProps<
  EdgeProxyLoginOwner,
  EdgeProxyDictionary,
  undefined,
  EdgeProxyStore,
  EdgeProxyLoginInject
>

export const EdgeProxyLoginAction: SlotComponent<EdgeProxyLoginActionProps> = (props) => {
  const { t, useStore, actions, disabled, builtinEndpoint, docsUrl, verifyProxy } = props
  const [open, setOpen] = useState(false)
  const hydrated = props.useHydrated()
  const mode = useStore((state) => state.mode)
  const endpoint = useStore((state) => state.endpoint)
  const token = useStore((state) => state.token)
  const lastAuthError = useStore((state) => state.lastAuthError)

  const isConfigured = mode === "builtin" ? token.trim().length > 0 : endpoint.trim().length > 0
  const needsSetup = hydrated && !isConfigured
  const status = lastAuthError ? "auth-error" : needsSetup ? "unconfigured" : "ready"

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        data-edge-proxy-login-action=""
        data-status={status}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
          lastAuthError
            ? "bg-destructive/10 text-destructive hover:bg-destructive/15"
            : needsSetup
              ? "bg-primary/12 text-primary hover:bg-primary/18 dark:bg-primary/18 dark:hover:bg-primary/24"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        )}
      >
        {lastAuthError ? (
          <ShieldAlert className="size-3.5 shrink-0" />
        ) : (
          <Globe className="size-3.5 shrink-0" />
        )}
        <span>
          {lastAuthError
            ? t("loginActionAuthError")
            : needsSetup
              ? t("loginActionUnconfigured")
              : t("title")}
        </span>
        {!lastAuthError && hydrated && isConfigured && (
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
        )}
      </button>

      <ResponsiveModal open={open} onOpenChange={setOpen}>
        <ResponsiveModalContent className="p-5 pt-6 sm:max-w-md" closeLabel={t("close")}>
          <ResponsiveModalHeader className="sr-only">
            <ResponsiveModalTitle>{t("title")}</ResponsiveModalTitle>
          </ResponsiveModalHeader>
          <ResponsiveModalBody className="pt-1 pb-1" drawerClassName="pt-2 pb-6">
            <EdgeProxyForm
              variant="settings"
              t={t}
              initialMode={mode}
              initialEndpoint={endpoint}
              initialToken={token}
              lastAuthError={lastAuthError}
              builtinEndpoint={builtinEndpoint}
              docsUrl={docsUrl}
              verifyProxy={verifyProxy}
              onSave={(payload) => actions.saveConfig(payload)}
              onClear={() => actions.clearConfig()}
              onSuccess={() => setOpen(false)}
            />
          </ResponsiveModalBody>
        </ResponsiveModalContent>
      </ResponsiveModal>
    </>
  )
}
