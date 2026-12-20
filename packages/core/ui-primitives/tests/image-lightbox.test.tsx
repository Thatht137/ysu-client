import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { ImageLightbox } from "../src"
import {
  clampTransform,
  computeDismissVisual,
  computeDoubleTapTarget,
  computePinchTransform,
  computeWheelZoom,
  DEFAULT_DOUBLE_TAP_SCALE,
  DEFAULT_TRANSFORM,
  LightboxVelocityTracker,
  MAX_SCALE,
  MIN_SCALE,
  rubberband,
  shouldDismissOnRelease,
  shouldSwipeGallery,
} from "../src/lightbox-gesture"

const VIEW = { left: 0, top: 0, width: 390, height: 844 }
const SQUARE = { width: 390, height: 390 }
const TALL_SCREENSHOT = { width: 120, height: 844 }

describe("lightbox-gesture math", () => {
  it("applies iOS-style rubberband damping only outside [min, max]", () => {
    expect(rubberband(50, 0, 100)).toBe(50)
    expect(rubberband(150, 0, 100)).toBeGreaterThan(100)
    expect(rubberband(150, 0, 100)).toBeLessThan(150)
    expect(rubberband(-50, 0, 100)).toBeLessThan(0)
    expect(rubberband(-50, 0, 100)).toBeGreaterThan(-50)
  })

  it("clamps pan and resets to origin at minimum scale", () => {
    expect(clampTransform({ scale: 1, x: 40, y: -30 }, VIEW, SQUARE)).toEqual(DEFAULT_TRANSFORM)
    const zoomed = clampTransform({ scale: 2, x: 500, y: -500 }, VIEW, SQUARE)
    expect(zoomed.scale).toBe(2)
    expect(zoomed.x).toBe(195)
    expect(zoomed.y).toBe(0)
  })

  it("zooms tall narrow images to fill viewport width on double-tap and resets when zoomed", () => {
    const target = computeDoubleTapTarget(195, 422, MIN_SCALE, VIEW, TALL_SCREENSHOT)
    expect(target.scale).toBeGreaterThan(DEFAULT_DOUBLE_TAP_SCALE)
    expect(target.scale).toBeLessThanOrEqual(MAX_SCALE)
    expect(computeDoubleTapTarget(195, 422, target.scale, VIEW, TALL_SCREENSHOT)).toEqual(
      DEFAULT_TRANSFORM
    )
  })

  it("computes pinch and wheel zoom within valid bounds", () => {
    const pinched = computePinchTransform(
      { dist: 100, midX: 195, midY: 422, scale: 1, x: 0, y: 0 },
      { dist: 200, midX: 195, midY: 422 },
      VIEW,
      SQUARE
    )
    expect(pinched.scale).toBeCloseTo(2, 3)

    const wheeledIn = computeWheelZoom(195, 422, -100, DEFAULT_TRANSFORM, VIEW, SQUARE)
    expect(wheeledIn.scale).toBeGreaterThan(1)
    const wheeledOut = computeWheelZoom(195, 422, 100, DEFAULT_TRANSFORM, VIEW, SQUARE)
    expect(wheeledOut).toEqual(DEFAULT_TRANSFORM)
  })

  it("evaluates dismiss drag visual, release threshold, swipe navigation, and velocity", () => {
    const visual = computeDismissVisual(30, 120, 844)
    expect(visual.scale).toBeLessThan(1)
    expect(visual.backdropOpacity).toBeLessThan(1)

    expect(shouldDismissOnRelease(100, 0)).toBe(true)
    expect(shouldDismissOnRelease(40, 0.8)).toBe(true)
    expect(shouldDismissOnRelease(20, 0.1)).toBe(false)

    expect(shouldSwipeGallery(-120, -0.5, 390, 0, 3)).toBe(1)
    expect(shouldSwipeGallery(120, 0.5, 390, 0, 3)).toBe(0)
    expect(shouldSwipeGallery(120, 0.5, 390, 1, 3)).toBe(-1)

    const tracker = new LightboxVelocityTracker()
    tracker.add(0, 0, 0)
    tracker.add(100, 50, 50)
    expect(tracker.velocity(50)).toEqual({ vx: 2, vy: 1 })
  })
})

describe("ImageLightbox", () => {
  it("renders multi-image counter, navigation controls, and save button when onSave is provided", () => {
    const html = renderToStaticMarkup(
      <ImageLightbox
        items={[
          { src: "https://example.com/1.png", alt: "First" },
          { src: "https://example.com/2.png", alt: "Second" },
        ]}
        initialIndex={0}
        onClose={vi.fn()}
        onSave={vi.fn()}
        labels={{ save: "保存", saveTitle: "保存图片", close: "关闭", next: "下一张" }}
      />
    )
    expect(html).toContain('data-slot="image-lightbox"')
    expect(html).toContain("1 / 2")
    expect(html).toContain('aria-label="关闭"')
    expect(html).toContain('aria-label="下一张"')
    expect(html).toContain('aria-label="保存图片"')
    expect(html).toContain('src="https://example.com/1.png"')
  })

  it("renders built-in save button and drawer isolation markers by default, and hides save when allowSave is false", () => {
    const defaultHtml = renderToStaticMarkup(
      <ImageLightbox
        items={[{ src: "https://example.com/only.png", alt: "Only" }]}
        onClose={vi.fn()}
      />
    )
    expect(defaultHtml).not.toContain('data-slot="image-lightbox-counter"')
    expect(defaultHtml).toContain('aria-label="Save image"')
    expect(defaultHtml).toContain("data-vaul-no-drag")
    expect(defaultHtml).toContain("data-lightbox-layer")
    expect(defaultHtml).toContain("pointer-events-auto")
    expect(defaultHtml).toContain("pointer-events:auto")
    expect(defaultHtml).toContain('src="https://example.com/only.png"')

    const noSaveHtml = renderToStaticMarkup(
      <ImageLightbox
        items={[{ src: "https://example.com/only.png", alt: "Only" }]}
        onClose={vi.fn()}
        allowSave={false}
      />
    )
    expect(noSaveHtml).not.toContain('aria-label="Save image"')
  })
})
