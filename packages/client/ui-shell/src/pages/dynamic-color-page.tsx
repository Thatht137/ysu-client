import { useEffect, useRef, useState } from "react"
import { Check } from "lucide-react"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  Slider,
  Switch,
} from "@orahako/ui-primitives"
import type { DerivedComponentProps, ObservableSource, SlotComponent } from "@orahako/sdk"
import "../slots-declare"
import type { ShellDictionary } from "../dictionary"
import {
  extractPaletteFromImageSource,
  formatDynamicSwatchColor,
  normalizeHexColor,
  oklchToHex,
  parseHexToDynamicColorSeed,
  PRESET_DYNAMIC_COLORS,
} from "../dynamic-color"
import type { AppearanceStoreInstance } from "../store"

export interface DynamicColorPageInject {
  readonly hooks: {
    readonly backgroundUrl: ObservableSource<string | null>
  }
}

export type DynamicColorPageProps = DerivedComponentProps<
  Record<string, never>,
  ShellDictionary,
  undefined,
  AppearanceStoreInstance,
  DynamicColorPageInject
>

const DEFAULT_CUSTOM_COLOR = "#e46b8e"
const HUE_TRACK_BACKGROUND =
  "linear-gradient(to right, oklch(0.62 0.16 0), oklch(0.62 0.16 60), oklch(0.62 0.16 120), oklch(0.62 0.16 180), oklch(0.62 0.16 240), oklch(0.62 0.16 300), oklch(0.62 0.16 360))"

export const DynamicColorPage: SlotComponent<DynamicColorPageProps> = (props) => {
  const { t, useStore, actions } = props
  const backgroundUrl = props.useBackgroundUrl()
  const dynamicColorEnabled = useStore((s) => s.dynamicColorEnabled)
  const dynamicColorSource = useStore((s) => s.dynamicColorSource)
  const customDynamicColor = useStore((s) => s.customDynamicColor)
  const backgroundPalette = useStore((s) => s.backgroundPalette)
  const backgroundSeedIndex = useStore((s) => s.backgroundSeedIndex)

  const extractedUrlRef = useRef<string | null>(null)
  const initialCustomSeed = parseHexToDynamicColorSeed(
    customDynamicColor || DEFAULT_CUSTOM_COLOR
  ) ?? { h: 350, c: 0.14 }
  const [pickerHue, setPickerHue] = useState<number>(Math.round(initialCustomSeed.h))
  const [pickerChroma, setPickerChroma] = useState<number>(
    Math.min(20, Math.max(5, Math.round(initialCustomSeed.c * 100)))
  )
  const [hexDraft, setHexDraft] = useState<string>(customDynamicColor || DEFAULT_CUSTOM_COLOR)
  const normalizedHexDraft = normalizeHexColor(hexDraft)
  const pickerColor = normalizedHexDraft ?? customDynamicColor ?? DEFAULT_CUSTOM_COLOR

  const applyPickerOklch = (nextHue: number, nextChroma: number) => {
    const clampedHue = ((Math.round(nextHue) % 360) + 360) % 360
    const clampedChroma = Math.min(20, Math.max(5, Math.round(nextChroma)))
    const hex = oklchToHex(0.58, clampedChroma / 100, clampedHue)
    setPickerHue(clampedHue)
    setPickerChroma(clampedChroma)
    setHexDraft(hex)
    actions.setCustomDynamicColor(hex)
  }

  const applyPresetOrHex = (hex: string) => {
    const normalized = normalizeHexColor(hex)
    if (!normalized) return
    const seed = parseHexToDynamicColorSeed(normalized)
    if (seed) {
      setPickerHue(Math.round(seed.h))
      setPickerChroma(Math.min(20, Math.max(5, Math.round(seed.c * 100))))
    }
    setHexDraft(normalized)
    actions.setCustomDynamicColor(normalized)
  }

  useEffect(() => {
    if (!backgroundUrl) {
      extractedUrlRef.current = null
      return
    }
    if (backgroundPalette.length > 0 || extractedUrlRef.current === backgroundUrl) return

    let cancelled = false
    extractedUrlRef.current = backgroundUrl
    void extractPaletteFromImageSource(backgroundUrl).then((palette) => {
      if (!cancelled && palette.length > 0) actions.setBackgroundPalette(palette, 0)
    })
    return () => {
      cancelled = true
    }
  }, [backgroundUrl, backgroundPalette.length, actions])

  return (
    <div className="flex flex-col gap-6" data-page="dynamic-color">
      <h1 className="hidden text-lg font-semibold md:block">{t("dynamicColor.title")}</h1>

      <Card data-dynamic-color-preview="">
        <CardHeader>
          <CardTitle className="text-base">{t("dynamicColor.preview")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="rounded-xl bg-background p-4 ring-1 ring-border/60">
            <div className="mb-3 flex items-center gap-2">
              <span className="h-2.5 w-14 rounded-full bg-primary" />
              <span className="h-2.5 w-9 rounded-full bg-secondary" />
              <span className="ml-auto h-2.5 w-5 rounded-full bg-accent" />
            </div>
            <div className="flex items-center gap-3 rounded-lg bg-card p-3 shadow-xs ring-1 ring-border/50">
              <span className="size-9 shrink-0 rounded-lg bg-primary/12" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{t("dynamicColor.previewTitle")}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {t("dynamicColor.previewDescription")}
                </div>
              </div>
              <span className="rounded-md bg-primary px-2.5 py-1.5 text-xs text-primary-foreground">
                {t("dynamicColor.previewAction")}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2" aria-hidden="true">
            <span
              className="h-8 rounded-lg bg-primary ring-1 ring-foreground/10"
              data-preview-token="primary"
            />
            <span
              className="h-8 rounded-lg bg-secondary ring-1 ring-foreground/10"
              data-preview-token="secondary"
            />
            <span
              className="h-8 rounded-lg bg-card ring-1 ring-border"
              data-preview-token="surface"
            />
            <span
              className="h-8 rounded-lg bg-accent ring-1 ring-foreground/10"
              data-preview-token="accent"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex items-center justify-between gap-4">
          <FieldLabel>{t("dynamicColor.enabled")}</FieldLabel>
          <Switch
            checked={dynamicColorEnabled}
            onCheckedChange={actions.setDynamicColorEnabled}
            aria-label={t("dynamicColor.enabled")}
          />
        </CardContent>
      </Card>

      {backgroundUrl && (
        <Card data-background-palette-section="">
          <CardHeader>
            <CardTitle className="text-base">{t("dynamicColor.fromBackground")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="flex flex-wrap items-center gap-2.5 p-1"
              role="group"
              aria-label={t("dynamicColor.fromBackground")}
              data-background-palette=""
            >
              {backgroundPalette.map((seed, index) => {
                const selected =
                  dynamicColorEnabled &&
                  dynamicColorSource === "background" &&
                  backgroundSeedIndex === index
                return (
                  <button
                    key={`${seed.h}-${seed.c}`}
                    type="button"
                    data-dynamic-color-swatch={index}
                    aria-label={t("dynamicColor.swatchLabel", { index: index + 1 })}
                    aria-pressed={selected}
                    onClick={() => {
                      actions.setBackgroundSeedIndex(index)
                      if (!dynamicColorEnabled) actions.setDynamicColorEnabled(true)
                    }}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full text-white shadow-xs transition-transform active:scale-95",
                      selected
                        ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                        : "ring-1 ring-foreground/15 hover:scale-105"
                    )}
                    style={{ backgroundColor: formatDynamicSwatchColor(seed) }}
                  >
                    {selected && <Check className="size-4 stroke-[2.5]" />}
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Card data-dynamic-color-custom="">
        <CardHeader>
          <CardTitle className="text-base">{t("dynamicColor.custom")}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-6">
            <Field>
              <FieldLabel>{t("dynamicColor.presets")}</FieldLabel>
              <div className="flex flex-wrap items-center gap-2.5 p-1">
                {PRESET_DYNAMIC_COLORS.map((hex) => {
                  const active = customDynamicColor === hex && dynamicColorSource === "custom"
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => applyPresetOrHex(hex)}
                      aria-label={hex}
                      aria-pressed={active}
                      className={cn(
                        "flex size-8 items-center justify-center rounded-full text-white shadow-xs transition-transform active:scale-95",
                        active
                          ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                          : "ring-1 ring-foreground/15 hover:scale-105"
                      )}
                      style={{ backgroundColor: hex }}
                    >
                      {active && <Check className="size-4 stroke-[2.5]" />}
                    </button>
                  )
                })}
              </div>
            </Field>

            <Field>
              <FieldLabel>{t("dynamicColor.hex")}</FieldLabel>
              <div className="flex items-center gap-3">
                <div
                  className="relative size-11 shrink-0 overflow-hidden rounded-xl shadow-xs ring-1 ring-foreground/10 transition-colors"
                  style={{ backgroundColor: pickerColor }}
                  data-dynamic-color-picker-swatch=""
                >
                  <input
                    type="color"
                    value={pickerColor}
                    onChange={(event) => applyPresetOrHex(event.target.value)}
                    aria-label={t("dynamicColor.hex")}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    data-dynamic-color-native-picker=""
                  />
                </div>
                <Input
                  value={hexDraft}
                  onChange={(event) => {
                    const value = event.target.value
                    setHexDraft(value)
                    const normalized = normalizeHexColor(value)
                    if (normalized && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
                      const seed = parseHexToDynamicColorSeed(normalized)
                      if (seed) {
                        setPickerHue(Math.round(seed.h))
                        setPickerChroma(Math.min(20, Math.max(5, Math.round(seed.c * 100))))
                      }
                      actions.setCustomDynamicColor(normalized)
                    }
                  }}
                  onBlur={() => {
                    const normalized = normalizeHexColor(hexDraft)
                    if (normalized) applyPresetOrHex(normalized)
                  }}
                  placeholder={DEFAULT_CUSTOM_COLOR}
                  maxLength={7}
                  className="h-10 flex-1 font-mono text-sm"
                  data-dynamic-color-hex=""
                />
              </div>
              <p className="text-xs leading-5 text-muted-foreground">{t("dynamicColor.hint")}</p>
            </Field>

            <Field className="gap-3">
              <div className="flex items-center justify-between">
                <FieldLabel>{t("dynamicColor.hue")}</FieldLabel>
                <span
                  className="font-mono text-xs text-muted-foreground"
                  data-dynamic-color-hue-value=""
                >
                  {pickerHue}°
                </span>
              </div>
              <div className="relative flex h-6 items-center">
                <div
                  className="absolute inset-x-0 h-2.5 rounded-full ring-1 ring-foreground/10"
                  style={{ background: HUE_TRACK_BACKGROUND }}
                  data-dynamic-color-hue-track=""
                />
                <Slider
                  haptics={false}
                  value={[pickerHue]}
                  onValueChange={(values) => applyPickerOklch(values[0] ?? pickerHue, pickerChroma)}
                  min={0}
                  max={359}
                  step={1}
                  className="z-10 [&_[data-slot=slider-range]]:hidden [&_[data-slot=slider-track]]:bg-transparent dark:[&_[data-slot=slider-track]]:bg-transparent"
                  data-dynamic-color-hue=""
                />
              </div>
            </Field>

            <Field className="gap-3">
              <div className="flex items-center justify-between">
                <FieldLabel>{t("dynamicColor.chroma")}</FieldLabel>
                <span
                  className="font-mono text-xs text-muted-foreground"
                  data-dynamic-color-chroma-value=""
                >
                  {pickerChroma}
                </span>
              </div>
              <div className="relative flex h-6 items-center">
                <div
                  className="absolute inset-x-0 h-2.5 rounded-full ring-1 ring-foreground/10"
                  style={{
                    background: `linear-gradient(to right, oklch(0.58 0.05 ${pickerHue}), oklch(0.58 0.20 ${pickerHue}))`,
                  }}
                  data-dynamic-color-chroma-track=""
                />
                <Slider
                  haptics={false}
                  value={[pickerChroma]}
                  onValueChange={(values) => applyPickerOklch(pickerHue, values[0] ?? pickerChroma)}
                  min={5}
                  max={20}
                  step={1}
                  className="z-10 [&_[data-slot=slider-range]]:hidden [&_[data-slot=slider-track]]:bg-transparent dark:[&_[data-slot=slider-track]]:bg-transparent"
                  data-dynamic-color-chroma=""
                />
              </div>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>
    </div>
  )
}
