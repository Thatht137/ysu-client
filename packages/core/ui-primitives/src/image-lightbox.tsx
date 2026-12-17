"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react"
import { toast } from "sonner"
import { useBackLayer } from "./back-layer"
import { Button } from "./button"
import { useDialogScope } from "./dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "./drawer"
import { useHaptics } from "./haptics"
import { useImageSave } from "./image-save"
import { OverlayLayerProvider } from "./overlay-stack"
import {
  clamp,
  clampTransform,
  computeDismissVisual,
  computeDoubleTapTarget,
  computePanBounds,
  computePinchTransform,
  computeWheelZoom,
  DEFAULT_TRANSFORM,
  DOUBLE_TAP_DIST_PX,
  DOUBLE_TAP_MS,
  LightboxVelocityTracker,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_PX,
  MIN_SCALE,
  rubberband,
  rubberbandTransform,
  shouldDismissOnRelease,
  shouldSwipeGallery,
  SLIDE_GAP_PX,
  TAP_SLOP_PX,
  type LightboxPinchStart,
  type LightboxRectSize,
  type LightboxTransform,
  type LightboxViewportBox,
} from "./lightbox-gesture"
import { Skeleton } from "./skeleton"

export interface ImageLightboxItem {
  /** Primary image source URL (or identifier passed to `loadImage`). */
  readonly src: string
  /** Low-resolution placeholder shown while the full image loads. */
  readonly previewSrc?: string
  /** Already-resolved object URL or image URL reused immediately without re-fetching. */
  readonly initialSrc?: string
  /** Accessible alt text and fallback label. */
  readonly alt?: string
}

export interface ImageLightboxSaveContext {
  readonly item: ImageLightboxItem
  readonly index: number
  /** Currently displayed `img.currentSrc || img.src` when available. */
  readonly resolvedSrc: string | null
}

export interface ImageLightboxLabels {
  readonly close: string
  readonly previous: string
  readonly next: string
  readonly save: string
  readonly saveTitle: string
  readonly saveDescription: string
  readonly saveSuccess: string
  readonly saveFailed: string
  readonly cancel: string
}

export interface ImageLightboxProps {
  readonly items: readonly ImageLightboxItem[]
  readonly initialIndex?: number
  readonly onClose: () => void
  /**
   * Optional custom image loader (e.g. fetching through `ctx.http` for non-CORS hosts).
   * Return an object URL / data URL string or a `Blob` (managed and revoked automatically).
   */
  readonly loadImage?: (item: ImageLightboxItem) => Promise<string | Blob>
  /**
   * Custom save action override. When omitted and `allowSave` is true (default),
   * the lightbox uses the host `ImageSaveProvider` (e.g. native gallery) or falls back
   * to a browser download.
   */
  readonly onSave?: (context: ImageLightboxSaveContext) => Promise<void> | void
  /** Enable the built-in save button and long-press save drawer (defaults to `true`). */
  readonly allowSave?: boolean
  /** Enable touch long-press save drawer when saving is enabled (defaults to `true`). */
  readonly enableLongPressSave?: boolean
  /** Disable native context menu on the lightbox surface (useful on native touch WebViews). */
  readonly preventContextMenu?: boolean
  /** Optional localized button and drawer labels. */
  readonly labels?: Partial<ImageLightboxLabels>
}

const DEFAULT_LABELS_EN: ImageLightboxLabels = {
  close: "Close",
  previous: "Previous image",
  next: "Next image",
  save: "Save",
  saveTitle: "Save image",
  saveDescription: "Save this image to your device.",
  saveSuccess: "Saved image",
  saveFailed: "Failed to save image",
  cancel: "Cancel",
}

const DEFAULT_LABELS_ZH: ImageLightboxLabels = {
  close: "关闭",
  previous: "上一张",
  next: "下一张",
  save: "保存",
  saveTitle: "保存图片",
  saveDescription: "将当前图片保存到设备。",
  saveSuccess: "图片已保存",
  saveFailed: "保存图片失败",
  cancel: "取消",
}

function getDefaultLabels(): ImageLightboxLabels {
  if (
    typeof document !== "undefined" &&
    document.documentElement.lang?.toLowerCase().startsWith("zh")
  ) {
    return DEFAULT_LABELS_ZH
  }
  return DEFAULT_LABELS_EN
}

function inferImageExtension(mimeType: string, sourceUrl: string): string {
  const mime = mimeType.toLowerCase().split(";")[0]?.trim() ?? ""
  if (mime === "image/png") return "png"
  if (mime === "image/webp") return "webp"
  if (mime === "image/gif") return "gif"
  if (mime === "image/avif") return "avif"
  if (mime === "image/svg+xml") return "svg"
  if (mime === "image/jpeg" || mime === "image/jpg") return "jpg"
  const match = sourceUrl.split(/[?#]/)[0]?.match(/\.([a-z0-9]{2,5})$/i)
  if (match?.[1]) return match[1].toLowerCase()
  return "jpg"
}

function buildSaveFileName(mimeType: string, sourceUrl: string): string {
  const ext = inferImageExtension(mimeType, sourceUrl)
  return `orahako-image-${Date.now()}.${ext}`
}

function triggerBrowserDownload(href: string, fileName: string, openInNewTab = false): void {
  const anchor = document.createElement("a")
  anchor.href = href
  anchor.download = fileName
  if (openInNewTab) {
    anchor.target = "_blank"
    anchor.rel = "noopener noreferrer"
  }
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

const LIGHTBOX_TRANSITION_MS = 200
const BACKDROP_ALPHA = 0.9

type GestureMode = "idle" | "pending" | "pan" | "dismiss" | "swipe" | "pinch"

function LightboxSlide({
  item,
  index,
  activeIndex,
  loadImage,
  blobCache,
  blobDataCache,
  setWrapRef,
  setImgRef,
  onImageLoad,
}: {
  item: ImageLightboxItem
  index: number
  activeIndex: number
  loadImage?: (item: ImageLightboxItem) => Promise<string | Blob>
  blobCache: Map<string, string>
  blobDataCache: Map<string, Blob>
  setWrapRef: (index: number, el: HTMLDivElement | null) => void
  setImgRef: (index: number, el: HTMLImageElement | null) => void
  onImageLoad: (index: number) => void
}) {
  const needsLoader = Boolean(loadImage) && !item.initialSrc && !blobCache.has(item.src)
  const initialResolved =
    item.initialSrc ?? blobCache.get(item.src) ?? (loadImage ? null : item.src)
  const [fullSrc, setFullSrc] = React.useState<string | null>(initialResolved)
  const [failed, setFailed] = React.useState(false)
  const shouldLoad = Math.abs(index - activeIndex) <= 1

  React.useEffect(() => {
    if (!loadImage) {
      setFullSrc(item.initialSrc ?? item.src)
      setFailed(false)
      return
    }
    if (item.initialSrc) {
      setFullSrc(item.initialSrc)
      setFailed(false)
      return
    }
    const cached = blobCache.get(item.src)
    if (cached) {
      setFullSrc(cached)
      setFailed(false)
      return
    }
    if (!shouldLoad) return

    let cancelled = false
    setFailed(false)
    loadImage(item)
      .then((result) => {
        if (cancelled) return
        if (typeof result === "string") {
          setFullSrc(result)
          return
        }
        const existing = blobCache.get(item.src)
        const objectUrl = existing ?? URL.createObjectURL(result)
        if (!existing) blobCache.set(item.src, objectUrl)
        blobDataCache.set(item.src, result)
        setFullSrc(objectUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
    }
  }, [loadImage, item, shouldLoad, blobCache, blobDataCache, needsLoader])

  const displaySrc = fullSrc ?? item.previewSrc ?? null

  return (
    <div className="flex h-full w-full shrink-0 items-center justify-center overflow-hidden">
      <div
        ref={(el) => setWrapRef(index, el)}
        className="flex h-full w-full items-center justify-center will-change-transform"
      >
        {displaySrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={(el) => setImgRef(index, el)}
            src={displaySrc}
            alt={item.alt ?? ""}
            draggable={false}
            onLoad={() => onImageLoad(index)}
            className="max-h-full max-w-full object-contain select-none md:max-h-[92%] md:max-w-[92%]"
          />
        ) : failed ? (
          <div className="rounded-xl bg-white/10 px-4 py-2 text-xs text-white/75">
            {item.alt || "—"}
          </div>
        ) : (
          <Skeleton className="h-56 w-56 rounded-2xl bg-white/10" />
        )}
      </div>
    </div>
  )
}

function ImageLightbox({
  items,
  initialIndex = 0,
  onClose,
  loadImage,
  onSave,
  allowSave = true,
  enableLongPressSave = true,
  preventContextMenu = false,
  labels: labelOverrides,
}: ImageLightboxProps) {
  const labels = React.useMemo(
    () => ({ ...getDefaultLabels(), ...labelOverrides }),
    [labelOverrides]
  )
  const performHaptic = useHaptics()
  const { saveImage: hostSaveImage, fetchImage: hostFetchImage } = useImageSave()
  const safeInitial = clamp(initialIndex, 0, Math.max(0, items.length - 1))
  const [activeIndex, setActiveIndex] = React.useState(safeInitial)
  const [entered, setEntered] = React.useState(false)
  const [closing, setClosing] = React.useState(false)
  const [zoomedIn, setZoomedIn] = React.useState(false)
  const [hudVisible, setHudVisible] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [saveSheetOpen, setSaveSheetOpen] = React.useState(false)

  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  const trackRef = React.useRef<HTMLDivElement | null>(null)
  const slideWrapRefs = React.useRef(new Map<number, HTMLDivElement>())
  const slideImgRefs = React.useRef(new Map<number, HTMLImageElement>())
  const [blobCache] = React.useState(() => new Map<string, string>())
  const [blobDataCache] = React.useState(() => new Map<string, Blob>())

  const tfRef = React.useRef<LightboxTransform>({ ...DEFAULT_TRANSFORM })
  const activeIndexRef = React.useRef(safeInitial)
  const closingRef = React.useRef(false)
  const saveSheetOpenRef = React.useRef(false)

  React.useEffect(() => {
    activeIndexRef.current = activeIndex
  }, [activeIndex])

  React.useEffect(() => {
    closingRef.current = closing
  }, [closing])

  React.useEffect(() => {
    saveSheetOpenRef.current = saveSheetOpen
  }, [saveSheetOpen])

  const pointersRef = React.useRef(new Map<number, { x: number; y: number }>())
  const velocityRef = React.useRef(new LightboxVelocityTracker())
  const gestureRef = React.useRef<{
    mode: GestureMode
    downX: number
    downY: number
    downTime: number
    lastX: number
    lastY: number
    startTransform: LightboxTransform
    pinchStart: LightboxPinchStart | null
    pinchParticipated: boolean
    longPressed: boolean
    lastTapTime: number
    lastTapX: number
    lastTapY: number
  }>({
    mode: "idle",
    downX: 0,
    downY: 0,
    downTime: 0,
    lastX: 0,
    lastY: 0,
    startTransform: { ...DEFAULT_TRANSFORM },
    pinchStart: null,
    pinchParticipated: false,
    longPressed: false,
    lastTapTime: 0,
    lastTapX: 0,
    lastTapY: 0,
  })

  const longPressTimerRef = React.useRef<number | undefined>(undefined)
  const singleTapTimerRef = React.useRef<number | undefined>(undefined)
  const closeTimerRef = React.useRef<number | undefined>(undefined)
  const flingRafRef = React.useRef<number | undefined>(undefined)

  const count = items.length
  const canSave = Boolean(onSave) || allowSave
  const canLongPressSave = canSave && enableLongPressSave
  const dialogScope = useDialogScope()
  const isScopedModal = Boolean(dialogScope?.scopedModal)

  const cancelLongPress = React.useCallback(() => {
    clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = undefined
  }, [])

  const cancelSingleTap = React.useCallback(() => {
    clearTimeout(singleTapTimerRef.current)
    singleTapTimerRef.current = undefined
  }, [])

  const cancelFling = React.useCallback(() => {
    if (flingRafRef.current !== undefined) {
      cancelAnimationFrame(flingRafRef.current)
      flingRafRef.current = undefined
    }
  }, [])

  const getViewportBox = React.useCallback((): LightboxViewportBox => {
    const rect = viewportRef.current?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0) {
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    }
    return {
      left: 0,
      top: 0,
      width: typeof window !== "undefined" ? window.innerWidth : 390,
      height: typeof window !== "undefined" ? window.innerHeight : 844,
    }
  }, [])

  const getContentSize = React.useCallback((index = activeIndexRef.current): LightboxRectSize => {
    const img = slideImgRefs.current.get(index)
    return {
      width: img?.offsetWidth || 0,
      height: img?.offsetHeight || 0,
    }
  }, [])

  const isPointInsideImage = React.useCallback((clientX: number, clientY: number): boolean => {
    const img = slideImgRefs.current.get(activeIndexRef.current)
    if (!img) return false
    const r = img.getBoundingClientRect()
    return (
      r.width > 0 &&
      r.height > 0 &&
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    )
  }, [])

  const applySlideTransform = React.useCallback(
    (tf: LightboxTransform, animate: boolean, index = activeIndexRef.current) => {
      const el = slideWrapRefs.current.get(index)
      if (el) {
        el.style.transition = animate ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none"
        el.style.transform = `translate3d(${tf.x}px, ${tf.y}px, 0) scale(${tf.scale})`
      }
      if (index === activeIndexRef.current) {
        tfRef.current = tf
        setZoomedIn(tf.scale > MIN_SCALE + 0.01)
      }
    },
    []
  )

  const applyTrackPosition = React.useCallback(
    (offsetPx: number, animate: boolean, index = activeIndexRef.current) => {
      const track = trackRef.current
      if (!track) return
      const { width } = getViewportBox()
      const base = -index * (width + SLIDE_GAP_PX)
      track.style.transition = animate ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)" : "none"
      track.style.transform = `translate3d(${base + offsetPx}px, 0, 0)`
    },
    [getViewportBox]
  )

  const setBackdropOpacity = React.useCallback((opacity: number, animate: boolean) => {
    const vp = viewportRef.current
    if (!vp) return
    vp.style.transition = animate
      ? `background-color ${LIGHTBOX_TRANSITION_MS}ms ease-out, opacity ${LIGHTBOX_TRANSITION_MS}ms ease-out`
      : "none"
    vp.style.backgroundColor = `rgba(0, 0, 0, ${(BACKDROP_ALPHA * opacity).toFixed(3)})`
  }, [])

  const beginClose = React.useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    cancelLongPress()
    cancelSingleTap()
    cancelFling()
    pointersRef.current.clear()
    if (viewportRef.current) {
      viewportRef.current.style.transition = ""
    }
    setClosing(true)
    closeTimerRef.current = window.setTimeout(onClose, LIGHTBOX_TRANSITION_MS)
  }, [cancelFling, cancelLongPress, cancelSingleTap, onClose])

  const beginDismissClose = React.useCallback(
    (dx: number, dy: number) => {
      if (closingRef.current) return
      closingRef.current = true
      cancelLongPress()
      cancelSingleTap()
      cancelFling()
      pointersRef.current.clear()
      const el = slideWrapRefs.current.get(activeIndexRef.current)
      if (el) {
        const flyY = dy + (dy >= 0 ? 160 : -160)
        el.style.transition = `transform ${LIGHTBOX_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
        el.style.transform = `translate3d(${dx * 0.45}px, ${flyY}px, 0) scale(0.72)`
      }
      setBackdropOpacity(0, true)
      setClosing(true)
      closeTimerRef.current = window.setTimeout(onClose, LIGHTBOX_TRANSITION_MS)
    },
    [cancelFling, cancelLongPress, cancelSingleTap, onClose, setBackdropOpacity]
  )

  const clearPointers = React.useCallback(() => {
    pointersRef.current.clear()
    cancelLongPress()
    const g = gestureRef.current
    const wasActive = g.mode !== "idle" && g.mode !== "pending"
    g.mode = "idle"
    g.pinchStart = null
    if (wasActive && !closingRef.current) {
      applyTrackPosition(0, true)
      setBackdropOpacity(1, true)
      const clamped = clampTransform(tfRef.current, getViewportBox(), getContentSize())
      applySlideTransform(clamped, true)
    }
  }, [
    applySlideTransform,
    applyTrackPosition,
    cancelLongPress,
    getContentSize,
    getViewportBox,
    setBackdropOpacity,
  ])

  const goToIndex = React.useCallback(
    (nextIndex: number) => {
      const clampedIdx = clamp(nextIndex, 0, Math.max(0, items.length - 1))
      if (clampedIdx === activeIndexRef.current) {
        applyTrackPosition(0, true)
        return
      }
      cancelFling()
      const prevIdx = activeIndexRef.current
      activeIndexRef.current = clampedIdx
      setActiveIndex(clampedIdx)
      applyTrackPosition(0, true, clampedIdx)
      applySlideTransform({ ...DEFAULT_TRANSFORM }, true, prevIdx)
      tfRef.current = { ...DEFAULT_TRANSFORM }
      setZoomedIn(false)
    },
    [applySlideTransform, applyTrackPosition, cancelFling, items.length]
  )

  const startFling = React.useCallback(
    (initialVx: number, initialVy: number) => {
      cancelFling()
      let vx = initialVx
      let vy = initialVy
      let prevTime = performance.now()
      const startedAt = prevTime

      const step = (now: number) => {
        const dt = Math.min(32, Math.max(1, now - prevTime))
        prevTime = now

        const view = getViewportBox()
        const content = getContentSize()
        const cur = tfRef.current
        const bounds = computePanBounds(view, content, cur.scale)

        const rawX = cur.x + vx * dt
        const rawY = cur.y + vy * dt
        const outX = rawX < -bounds.maxX || rawX > bounds.maxX
        const outY = rawY < -bounds.maxY || rawY > bounds.maxY

        const nextTf = rubberbandTransform({ scale: cur.scale, x: rawX, y: rawY }, view, content)
        applySlideTransform(nextTf, false)

        const decay = Math.exp(-0.0045 * dt)
        vx *= outX ? decay * 0.55 : decay
        vy *= outY ? decay * 0.55 : decay

        if (Math.hypot(vx, vy) < 0.03 || now - startedAt > 900) {
          flingRafRef.current = undefined
          const settled = clampTransform(tfRef.current, view, content)
          if (settled.x !== tfRef.current.x || settled.y !== tfRef.current.y) {
            applySlideTransform(settled, true)
          }
          return
        }
        flingRafRef.current = requestAnimationFrame(step)
      }

      flingRafRef.current = requestAnimationFrame(step)
    },
    [applySlideTransform, cancelFling, getContentSize, getViewportBox]
  )

  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true))
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(longPressTimerRef.current)
      clearTimeout(singleTapTimerRef.current)
      clearTimeout(closeTimerRef.current)
      if (flingRafRef.current !== undefined) cancelAnimationFrame(flingRafRef.current)
      for (const objectUrl of blobCache.values()) {
        URL.revokeObjectURL(objectUrl)
      }
      blobCache.clear()
    }
  }, [blobCache])

  React.useEffect(() => {
    applyTrackPosition(0, false, activeIndexRef.current)
    const onResize = () => {
      applyTrackPosition(0, false, activeIndexRef.current)
      const clamped = clampTransform(tfRef.current, getViewportBox(), getContentSize())
      applySlideTransform(clamped, false)
    }
    window.addEventListener("resize", onResize)
    const vp = viewportRef.current
    const observer =
      vp && typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null
    if (vp && observer) observer.observe(vp)
    return () => {
      window.removeEventListener("resize", onResize)
      observer?.disconnect()
    }
  }, [applySlideTransform, applyTrackPosition, getContentSize, getViewportBox])

  React.useEffect(() => {
    const prevOverflow = !isScopedModal ? document.body.style.overflow : null
    if (!isScopedModal) {
      document.body.style.overflow = "hidden"
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!saveSheetOpenRef.current) beginClose()
      } else if (e.key === "ArrowLeft") {
        goToIndex(activeIndexRef.current - 1)
      } else if (e.key === "ArrowRight") {
        goToIndex(activeIndexRef.current + 1)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      if (prevOverflow !== null) {
        document.body.style.overflow = prevOverflow
      }
      window.removeEventListener("keydown", onKey)
    }
  }, [beginClose, goToIndex, isScopedModal])

  // Guard against WebView pinch-zoom bleed-through, desktop wheel scroll bleed-through, and ghost pointers
  React.useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const preventNativeTouchZoom = (e: TouchEvent) => {
      if (!saveSheetOpenRef.current) {
        e.preventDefault()
      }
    }
    const onWheel = (e: WheelEvent) => {
      if (saveSheetOpenRef.current || closingRef.current) return
      e.preventDefault()
      const next = computeWheelZoom(
        e.clientX,
        e.clientY,
        e.deltaY,
        tfRef.current,
        getViewportBox(),
        getContentSize()
      )
      applySlideTransform(next, false)
    }
    const onBlur = () => clearPointers()
    vp.addEventListener("touchmove", preventNativeTouchZoom, { passive: false })
    vp.addEventListener("wheel", onWheel, { passive: false })
    window.addEventListener("blur", onBlur)
    return () => {
      vp.removeEventListener("touchmove", preventNativeTouchZoom)
      vp.removeEventListener("wheel", onWheel)
      window.removeEventListener("blur", onBlur)
    }
  }, [applySlideTransform, clearPointers, getContentSize, getViewportBox])

  React.useEffect(() => {
    if (saveSheetOpen) {
      clearPointers()
    }
  }, [saveSheetOpen, clearPointers])

  useBackLayer(beginClose, !saveSheetOpen)

  const startLongPress = React.useCallback(() => {
    cancelLongPress()
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = undefined
      const g = gestureRef.current
      g.longPressed = true
      g.mode = "idle"
      g.lastTapTime = 0
      cancelSingleTap()
      performHaptic("longPress")
      setSaveSheetOpen(true)
    }, LONG_PRESS_MS)
  }, [cancelLongPress, cancelSingleTap, performHaptic])

  const handleSave = React.useCallback(async () => {
    if (!canSave || saving) return
    const index = activeIndexRef.current
    const item = items[index]
    if (!item) return
    const img = slideImgRefs.current.get(index)
    const resolvedSrc = img?.currentSrc || img?.src || null
    setSaving(true)
    try {
      if (onSave) {
        await onSave({ item, index, resolvedSrc })
        setSaveSheetOpen(false)
        return
      }
      const targetUrl = resolvedSrc || item.initialSrc || item.src
      let blob = blobDataCache.get(item.src) ?? null
      if (!blob && loadImage) {
        const loaded = await loadImage(item)
        if (loaded instanceof Blob) {
          blob = loaded
          blobDataCache.set(item.src, loaded)
        }
      }
      if (!blob && targetUrl) {
        try {
          const response = await fetch(targetUrl)
          if (response.ok) {
            blob = await response.blob()
          }
        } catch {
          // Cross-origin image without CORS headers; try host HTTP fetcher next.
        }
      }
      if (!blob && targetUrl && hostFetchImage && /^https?:\/\//i.test(targetUrl)) {
        try {
          blob = await hostFetchImage(targetUrl)
        } catch {
          // Host HTTP fetch failed; fall back to direct link download below.
        }
      }
      if (blob) {
        const fileName = buildSaveFileName(blob.type, item.src || targetUrl)
        if (hostSaveImage) {
          await hostSaveImage(blob, fileName)
        } else {
          const objectUrl = URL.createObjectURL(blob)
          try {
            triggerBrowserDownload(objectUrl, fileName)
          } finally {
            setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
          }
        }
        toast.success(labels.saveSuccess)
        setSaveSheetOpen(false)
        return
      }
      if (targetUrl) {
        triggerBrowserDownload(targetUrl, buildSaveFileName("", targetUrl), true)
        setSaveSheetOpen(false)
        return
      }
      toast.error(labels.saveFailed)
    } catch {
      if (!onSave) {
        toast.error(labels.saveFailed)
      }
    } finally {
      setSaving(false)
    }
  }, [
    blobDataCache,
    canSave,
    hostFetchImage,
    hostSaveImage,
    items,
    labels.saveFailed,
    labels.saveSuccess,
    loadImage,
    onSave,
    saving,
  ])

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    if (closingRef.current || saveSheetOpenRef.current) return
    if (e.pointerType === "mouse" && e.button !== 0) return

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture failures on synthetic or already-released pointers.
    }

    cancelFling()
    cancelSingleTap()
    if (pointersRef.current.size >= 2 && !pointersRef.current.has(e.pointerId)) {
      pointersRef.current.clear()
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    const g = gestureRef.current
    if (pointersRef.current.size === 1) {
      g.mode = "pending"
      g.downX = g.lastX = e.clientX
      g.downY = g.lastY = e.clientY
      g.downTime = performance.now()
      g.startTransform = { ...tfRef.current }
      g.pinchStart = null
      g.pinchParticipated = false
      g.longPressed = false
      velocityRef.current.reset()
      velocityRef.current.add(e.clientX, e.clientY, performance.now())
      if (canLongPressSave && e.pointerType === "touch") startLongPress()
    } else if (pointersRef.current.size === 2) {
      cancelLongPress()
      cancelSingleTap()
      if (g.mode === "dismiss") {
        setBackdropOpacity(1, false)
      } else if (g.mode === "swipe") {
        applyTrackPosition(0, true)
      }
      const [a, b] = [...pointersRef.current.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const midX = (a.x + b.x) / 2
      const midY = (a.y + b.y) / 2
      g.mode = "pinch"
      g.lastX = midX
      g.lastY = midY
      g.pinchParticipated = true
      g.pinchStart = {
        dist: Math.max(dist, 1),
        midX,
        midY,
        scale: tfRef.current.scale,
        x: tfRef.current.x,
        y: tfRef.current.y,
      }
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    const p = pointersRef.current.get(e.pointerId)
    if (!p || closingRef.current) return
    p.x = e.clientX
    p.y = e.clientY

    const g = gestureRef.current
    const view = getViewportBox()
    const content = getContentSize()

    if (pointersRef.current.size === 2 && g.pinchStart) {
      const [a, b] = [...pointersRef.current.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const midX = (a.x + b.x) / 2
      const midY = (a.y + b.y) / 2
      g.lastX = midX
      g.lastY = midY
      const next = computePinchTransform(g.pinchStart, { dist, midX, midY }, view, content)
      applySlideTransform(next, false)
      return
    }

    if (pointersRef.current.size !== 1) return

    const dx = e.clientX - g.downX
    const dy = e.clientY - g.downY
    const dist = Math.hypot(dx, dy)
    g.lastX = e.clientX
    g.lastY = e.clientY
    velocityRef.current.add(e.clientX, e.clientY, performance.now())

    if (dist > LONG_PRESS_SLOP_PX) {
      cancelLongPress()
    }

    if (g.mode === "pending" && dist > TAP_SLOP_PX) {
      cancelSingleTap()
      if (tfRef.current.scale > MIN_SCALE + 0.01) {
        g.mode = "pan"
        g.downX = e.clientX
        g.downY = e.clientY
        g.startTransform = { ...tfRef.current }
      } else if (count > 1 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.mode = "swipe"
      } else {
        g.mode = "dismiss"
      }
    }

    if (g.mode === "pan") {
      const next = rubberbandTransform(
        {
          scale: g.startTransform.scale,
          x: g.startTransform.x + (e.clientX - g.downX),
          y: g.startTransform.y + (e.clientY - g.downY),
        },
        view,
        content
      )
      applySlideTransform(next, false)
    } else if (g.mode === "dismiss") {
      const visual = computeDismissVisual(dx, dy, view.height)
      applySlideTransform({ scale: visual.scale, x: visual.x, y: visual.y }, false)
      setBackdropOpacity(visual.backdropOpacity, false)
    } else if (g.mode === "swipe") {
      const atStartEdge = activeIndexRef.current === 0 && dx > 0
      const atEndEdge = activeIndexRef.current === count - 1 && dx < 0
      const effectiveDx =
        atStartEdge || atEndEdge ? rubberband(dx, 0, 0, Math.max(view.width * 0.35, 96)) : dx
      applyTrackPosition(effectiveDx, false)
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.delete(e.pointerId)
    cancelLongPress()

    const g = gestureRef.current
    const view = getViewportBox()
    const content = getContentSize()

    if (pointersRef.current.size === 1) {
      const [rest] = [...pointersRef.current.values()] as [{ x: number; y: number }]
      g.mode = "pan"
      g.pinchStart = null
      g.downX = g.lastX = rest.x
      g.downY = g.lastY = rest.y
      g.startTransform = { ...tfRef.current }
      velocityRef.current.reset()
      velocityRef.current.add(rest.x, rest.y, performance.now())
      return
    }

    if (pointersRef.current.size > 0) return

    const mode = g.mode
    g.mode = "idle"
    g.pinchStart = null

    const now = performance.now()
    const { vx, vy } = velocityRef.current.velocity(now)

    if (mode === "dismiss") {
      const dx = e.clientX - g.downX
      const dy = e.clientY - g.downY
      if (shouldDismissOnRelease(dy, vy)) {
        beginDismissClose(dx, dy)
      } else {
        applySlideTransform({ ...DEFAULT_TRANSFORM }, true)
        setBackdropOpacity(1, true)
      }
      return
    }

    if (mode === "swipe") {
      const dx = e.clientX - g.downX
      const step = shouldSwipeGallery(dx, vx, view.width, activeIndexRef.current, count)
      if (step !== 0) {
        goToIndex(activeIndexRef.current + step)
      } else {
        applyTrackPosition(0, true)
      }
      return
    }

    if (mode === "pinch" || mode === "pan") {
      const clamped = clampTransform(tfRef.current, view, content)
      if (mode === "pan" && clamped.scale > MIN_SCALE + 0.01 && Math.hypot(vx, vy) > 0.16) {
        startFling(vx, vy)
      } else if (
        clamped.scale !== tfRef.current.scale ||
        clamped.x !== tfRef.current.x ||
        clamped.y !== tfRef.current.y
      ) {
        applySlideTransform(clamped, true)
      }
      return
    }

    if (mode !== "pending" || g.longPressed || g.pinchParticipated) return

    const tappedImage = isPointInsideImage(e.clientX, e.clientY)

    if (e.pointerType === "mouse") {
      if (!tappedImage) {
        beginClose()
        return
      }
      const target = computeDoubleTapTarget(
        e.clientX,
        e.clientY,
        tfRef.current.scale,
        view,
        content
      )
      applySlideTransform(target, true)
      return
    }

    if (!tappedImage && tfRef.current.scale <= MIN_SCALE + 0.01) {
      beginClose()
      return
    }

    const isDoubleTap =
      tappedImage &&
      g.downTime - g.lastTapTime < DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - g.lastTapX, e.clientY - g.lastTapY) < DOUBLE_TAP_DIST_PX

    if (isDoubleTap) {
      cancelSingleTap()
      g.lastTapTime = 0
      const target = computeDoubleTapTarget(
        e.clientX,
        e.clientY,
        tfRef.current.scale,
        view,
        content
      )
      applySlideTransform(target, true)
    } else {
      g.lastTapTime = now
      g.lastTapX = e.clientX
      g.lastTapY = e.clientY
      cancelSingleTap()
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = undefined
        if (tfRef.current.scale <= MIN_SCALE + 0.01) {
          beginClose()
        } else {
          setHudVisible((v) => !v)
        }
      }, DOUBLE_TAP_MS)
    }
  }

  function handleSlideImageLoad(index: number) {
    if (index !== activeIndexRef.current) return
    const clamped = clampTransform(tfRef.current, getViewportBox(), getContentSize(index))
    if (
      clamped.scale !== tfRef.current.scale ||
      clamped.x !== tfRef.current.x ||
      clamped.y !== tfRef.current.y
    ) {
      applySlideTransform(clamped, false, index)
    }
  }

  const shown = entered && !closing
  const stopPointerPropagation = (e: React.PointerEvent) => e.stopPropagation()
  const stopSyntheticPropagation = (e: React.SyntheticEvent) => e.stopPropagation()

  const overlay = (
    <div
      ref={viewportRef}
      data-slot="image-lightbox"
      data-lightbox-layer=""
      data-vaul-no-drag=""
      style={{
        backgroundColor: `rgba(0, 0, 0, ${BACKDROP_ALPHA})`,
        touchAction: "none",
        pointerEvents: "auto",
      }}
      className={`pointer-events-auto fixed inset-0 z-[70] overflow-hidden transition-opacity duration-200 select-none ${
        shown ? "opacity-100" : "opacity-0"
      } ${zoomedIn ? "cursor-move" : "cursor-zoom-in"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        e.stopPropagation()
        clearPointers()
      }}
      onLostPointerCapture={(e) => {
        e.stopPropagation()
        clearPointers()
      }}
      onTouchStart={stopSyntheticPropagation}
      onTouchMove={stopSyntheticPropagation}
      onTouchEnd={stopSyntheticPropagation}
      onMouseDown={stopSyntheticPropagation}
      onClick={stopSyntheticPropagation}
      onContextMenu={preventContextMenu || canLongPressSave ? (e) => e.preventDefault() : undefined}
      role="presentation"
    >
      <div
        ref={trackRef}
        style={{ gap: `${SLIDE_GAP_PX}px` }}
        className="flex h-full w-full will-change-transform"
      >
        {items.map((item, idx) => (
          <LightboxSlide
            key={`${item.src}-${idx}`}
            item={item}
            index={idx}
            activeIndex={activeIndex}
            loadImage={loadImage}
            blobCache={blobCache}
            blobDataCache={blobDataCache}
            setWrapRef={(i, el) => {
              if (el) slideWrapRefs.current.set(i, el)
              else slideWrapRefs.current.delete(i)
            }}
            setImgRef={(i, el) => {
              if (el) slideImgRefs.current.set(i, el)
              else slideImgRefs.current.delete(i)
            }}
            onImageLoad={handleSlideImageLoad}
          />
        ))}
      </div>

      <div
        onPointerDown={stopPointerPropagation}
        style={{
          top: "calc(0.75rem + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))",
          left: "calc(1rem + var(--safe-area-inset-left, env(safe-area-inset-left, 0px)))",
          right: "calc(1rem + var(--safe-area-inset-right, env(safe-area-inset-right, 0px)))",
        }}
        className={`pointer-events-none absolute z-10 flex items-center justify-between transition-opacity duration-150 ${
          hudVisible && shown ? "opacity-100" : "opacity-0"
        }`}
      >
        {count > 1 ? (
          <span
            data-slot="image-lightbox-counter"
            className="pointer-events-auto rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white tabular-nums backdrop-blur-md"
          >
            {activeIndex + 1} / {count}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          aria-label={labels.close}
          onClick={beginClose}
          className="pointer-events-auto rounded-full bg-black/45 p-2 text-white backdrop-blur-md transition-colors hover:bg-black/65"
        >
          <X className="size-5" />
        </button>
      </div>

      {count > 1 ? (
        <>
          {activeIndex > 0 ? (
            <button
              type="button"
              aria-label={labels.previous}
              onPointerDown={stopPointerPropagation}
              onClick={() => goToIndex(activeIndex - 1)}
              className={`absolute top-1/2 left-3 z-10 hidden -translate-y-1/2 rounded-full bg-black/45 p-2 text-white backdrop-blur-md transition-all hover:bg-black/65 md:inline-flex ${
                hudVisible && shown ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <ChevronLeft className="size-5" />
            </button>
          ) : null}
          {activeIndex < count - 1 ? (
            <button
              type="button"
              aria-label={labels.next}
              onPointerDown={stopPointerPropagation}
              onClick={() => goToIndex(activeIndex + 1)}
              className={`absolute top-1/2 right-3 z-10 hidden -translate-y-1/2 rounded-full bg-black/45 p-2 text-white backdrop-blur-md transition-all hover:bg-black/65 md:inline-flex ${
                hudVisible && shown ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <ChevronRight className="size-5" />
            </button>
          ) : null}
        </>
      ) : null}

      {canSave ? (
        <div
          onPointerDown={stopPointerPropagation}
          style={{
            bottom: "calc(1rem + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))",
            left: "calc(1rem + var(--safe-area-inset-left, env(safe-area-inset-left, 0px)))",
            right: "calc(1rem + var(--safe-area-inset-right, env(safe-area-inset-right, 0px)))",
          }}
          className={`pointer-events-none absolute z-10 flex items-center justify-end transition-opacity duration-150 ${
            hudVisible && shown ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            type="button"
            aria-label={labels.saveTitle}
            disabled={saving}
            onClick={() => void handleSave()}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-black/65 disabled:opacity-50"
          >
            <Download className="size-4" />
            <span>{labels.save}</span>
          </button>
        </div>
      ) : null}
    </div>
  )

  return (
    <OverlayLayerProvider zIndex={isScopedModal ? undefined : 70}>
      {!isScopedModal && typeof document !== "undefined"
        ? createPortal(overlay, document.body)
        : overlay}
      {canLongPressSave ? (
        <Drawer open={saveSheetOpen} onOpenChange={setSaveSheetOpen}>
          <DrawerContent data-lightbox-layer="">
            <DrawerHeader>
              <DrawerTitle>{labels.saveTitle}</DrawerTitle>
              <DrawerDescription>{labels.saveDescription}</DrawerDescription>
            </DrawerHeader>
            <DrawerFooter>
              <Button disabled={saving} onClick={() => void handleSave()}>
                <Download className="size-4" />
                {labels.save}
              </Button>
              <DrawerClose asChild>
                <Button variant="outline">{labels.cancel}</Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      ) : null}
    </OverlayLayerProvider>
  )
}

export { ImageLightbox }
