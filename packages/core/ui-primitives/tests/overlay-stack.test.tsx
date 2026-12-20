import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("radix-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("radix-ui")>()
  const passthrough = (tag: "div" | "span" = "div") => {
    function MockPrimitive({
      children,
      asChild: _asChild,
      sideOffset: _sideOffset,
      align: _align,
      position: _position,
      ...rest
    }: Record<string, unknown>) {
      const Tag = tag
      return <Tag {...rest}>{children as ReactNode}</Tag>
    }
    return MockPrimitive
  }
  return {
    ...actual,
    Dialog: {
      Root: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Trigger: passthrough("span"),
      Portal: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Close: passthrough("span"),
      Overlay: passthrough("div"),
      Content: passthrough("div"),
      Title: passthrough("div"),
      Description: passthrough("div"),
    },
    DropdownMenu: {
      ...actual.DropdownMenu,
      Root: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Trigger: passthrough("span"),
      Portal: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Content: passthrough("div"),
      SubContent: passthrough("div"),
      Item: passthrough("div"),
    },
    Select: {
      ...actual.Select,
      Root: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Trigger: passthrough("span"),
      Portal: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Content: passthrough("div"),
      Viewport: passthrough("div"),
      ScrollUpButton: passthrough("div"),
      ScrollDownButton: passthrough("div"),
    },
    Tooltip: {
      ...actual.Tooltip,
      Provider: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Root: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Trigger: passthrough("span"),
      Portal: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Content: passthrough("div"),
      Arrow: passthrough("span"),
    },
  }
})

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogScopeProvider,
  DialogTitle,
} from "../src/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "../src/dropdown-menu"
import {
  acquireOverlayLayer,
  OVERLAY_Z_BASE,
  OVERLAY_Z_STEP,
  OverlayLayerProvider,
  releaseOverlayLayer,
  useFloatingOverlayZIndex,
} from "../src/overlay-stack"
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalTitle,
} from "../src/responsive-modal"
import { Select, SelectContent, SelectTrigger } from "../src/select"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "../src/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../src/tooltip"

describe("overlay stack allocator", () => {
  it("allocates ascending z-indices in open order and resets when all layers close", () => {
    const first = acquireOverlayLayer()
    const second = acquireOverlayLayer()
    const third = acquireOverlayLayer()

    expect(first.z).toBe(OVERLAY_Z_BASE)
    expect(second.z).toBe(OVERLAY_Z_BASE + OVERLAY_Z_STEP)
    expect(third.z).toBe(OVERLAY_Z_BASE + OVERLAY_Z_STEP * 2)

    // Releasing the middle layer still keeps the next allocation above the current top.
    releaseOverlayLayer(second.id)
    const fourth = acquireOverlayLayer()
    expect(fourth.z).toBe(third.z + OVERLAY_Z_STEP)

    // Releasing all layers resets back to OVERLAY_Z_BASE.
    releaseOverlayLayer(first.id)
    releaseOverlayLayer(third.id)
    releaseOverlayLayer(fourth.id)

    const fresh = acquireOverlayLayer()
    expect(fresh.z).toBe(OVERLAY_Z_BASE)
    releaseOverlayLayer(fresh.id)
  })

  it("honors a higher minZ such as opening above ImageLightbox", () => {
    const elevated = acquireOverlayLayer(70 + OVERLAY_Z_STEP)
    expect(elevated.z).toBe(72)
    const nested = acquireOverlayLayer()
    expect(nested.z).toBe(74)
    releaseOverlayLayer(nested.id)
    releaseOverlayLayer(elevated.id)
  })
})

describe("overlay stacking primitives", () => {
  it("elevates ResponsiveModal nested inside an explicit or stacked Dialog layer", () => {
    const html = renderToStaticMarkup(
      <Dialog open zIndex={50}>
        <DialogContent>
          <DialogTitle>Player</DialogTitle>
          <DialogDescription>Fullscreen player</DialogDescription>
          <ResponsiveModal open>
            <ResponsiveModalContent>
              <ResponsiveModalTitle>Lyrics Match</ResponsiveModalTitle>
              <ResponsiveModalDescription>Select lyrics</ResponsiveModalDescription>
            </ResponsiveModalContent>
          </ResponsiveModal>
        </DialogContent>
      </Dialog>
    )

    expect(html).toContain('data-slot="dialog-overlay" style="z-index:50"')
    expect(html).toContain('data-slot="dialog-content" style="z-index:51"')
    expect(html).toContain('data-slot="dialog-overlay" style="z-index:52"')
    expect(html).toContain('data-slot="dialog-content" style="z-index:53"')
  })

  it("elevates Sheet, Select, DropdownMenu, and Tooltip inside an OverlayLayerProvider", () => {
    function FloatingProbe() {
      return <span data-floating-z={String(useFloatingOverlayZIndex() ?? "none")} />
    }

    const html = renderToStaticMarkup(
      <OverlayLayerProvider zIndex={60}>
        <FloatingProbe />
        <Sheet open>
          <SheetContent>
            <SheetTitle>Nested Sheet</SheetTitle>
            <SheetDescription>Details</SheetDescription>
            <DropdownMenu open>
              <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
              <DropdownMenuContent />
            </DropdownMenu>
            <Select open>
              <SelectTrigger />
              <SelectContent />
            </Select>
            <TooltipProvider>
              <Tooltip open>
                <TooltipTrigger>Tip</TooltipTrigger>
                <TooltipContent>Hint</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </SheetContent>
        </Sheet>
      </OverlayLayerProvider>
    )

    expect(html).toContain('data-floating-z="62"')
    expect(html).toContain('data-slot="sheet-overlay" style="z-index:62"')
    expect(html).toContain('data-slot="sheet-content" data-side="right" style="z-index:63"')
    expect(html).toContain('data-slot="dropdown-menu-content" style="z-index:64"')
    expect(html).toContain(
      'data-slot="select-content" data-align-trigger="false" style="z-index:64"'
    )
    expect(html).toContain('data-slot="tooltip-content" style="z-index:64"')
  })

  it("does not inject global stack z-index into scopedModal dialogs", () => {
    const html = renderToStaticMarkup(
      <OverlayLayerProvider zIndex={60}>
        <DialogScopeProvider scopedModal>
          <Dialog open>
            <DialogContent>
              <DialogTitle>Scoped</DialogTitle>
              <DialogDescription>Window scoped</DialogDescription>
            </DialogContent>
          </Dialog>
        </DialogScopeProvider>
      </OverlayLayerProvider>
    )

    expect(html).toContain('data-scoped-modal="true"')
    expect(html).not.toContain("z-index:62")
    expect(html).not.toContain("z-index:63")
  })
})
