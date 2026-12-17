import * as React from "react"

export const OVERLAY_Z_BASE = 50
export const OVERLAY_Z_STEP = 2

export interface OverlayStackEntry {
  readonly id: number
  readonly z: number
}

const activeModalEntries: OverlayStackEntry[] = []
let nextEntryId = 1

export function acquireOverlayLayer(minZ: number = OVERLAY_Z_BASE): OverlayStackEntry {
  let topZ = -Infinity
  for (const entry of activeModalEntries) {
    if (entry.z > topZ) topZ = entry.z
  }
  const z =
    activeModalEntries.length === 0
      ? Math.max(OVERLAY_Z_BASE, minZ)
      : Math.max(topZ + OVERLAY_Z_STEP, minZ)
  const entry: OverlayStackEntry = { id: nextEntryId++, z }
  activeModalEntries.push(entry)
  return entry
}

export function releaseOverlayLayer(id: number): void {
  const index = activeModalEntries.findIndex((entry) => entry.id === id)
  if (index >= 0) {
    activeModalEntries.splice(index, 1)
  }
  if (activeModalEntries.length === 0) {
    nextEntryId = 1
  }
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

/**
 * Propagates the current modal/overlay base z-index to nested overlays and
 * floating popovers (`Select`, `DropdownMenu`, `Tooltip`).
 */
const OverlayLayerContext = React.createContext<number | undefined>(undefined)

export interface OverlayLayerProviderProps {
  readonly zIndex: number | undefined
  readonly children: React.ReactNode
}

export function OverlayLayerProvider({ zIndex, children }: OverlayLayerProviderProps) {
  return React.createElement(OverlayLayerContext.Provider, { value: zIndex }, children)
}

export function useParentOverlayZIndex(): number | undefined {
  return React.useContext(OverlayLayerContext)
}

export interface ModalLayerResult {
  readonly overlayZIndex: number | undefined
  readonly contentZIndex: number | undefined
  readonly layerZIndex: number | undefined
}

export function useOverlayModalLayer(options: {
  readonly open: boolean
  readonly explicitZIndex?: number
  readonly disabled?: boolean
}): ModalLayerResult {
  const { open, explicitZIndex, disabled = false } = options
  const parentZ = useParentOverlayZIndex()
  const [stackZ, setStackZ] = React.useState<number | undefined>(undefined)

  useIsomorphicLayoutEffect(() => {
    if (disabled || !open || explicitZIndex !== undefined) {
      return
    }
    const minZ = parentZ !== undefined ? parentZ + OVERLAY_Z_STEP : OVERLAY_Z_BASE
    const entry = acquireOverlayLayer(minZ)
    setStackZ(entry.z)
    return () => {
      releaseOverlayLayer(entry.id)
    }
  }, [disabled, open, explicitZIndex, parentZ])

  if (disabled) {
    return {
      overlayZIndex: undefined,
      contentZIndex: undefined,
      layerZIndex: parentZ,
    }
  }

  const fallbackZ = parentZ !== undefined ? parentZ + OVERLAY_Z_STEP : undefined
  const resolvedZ = explicitZIndex ?? (open ? (stackZ ?? fallbackZ) : stackZ)
  if (resolvedZ === undefined) {
    return {
      overlayZIndex: undefined,
      contentZIndex: undefined,
      layerZIndex: parentZ,
    }
  }

  return {
    overlayZIndex: resolvedZ,
    contentZIndex: resolvedZ + 1,
    layerZIndex: resolvedZ,
  }
}

/**
 * Returns the elevated z-index for portaled floating menus (`Select`,
 * `DropdownMenu`, `Tooltip`) when rendered inside a modal/overlay layer.
 */
export function useFloatingOverlayZIndex(explicitZIndex?: number): number | undefined {
  const parentZ = useParentOverlayZIndex()
  if (explicitZIndex !== undefined) return explicitZIndex
  if (parentZ === undefined) return undefined
  return parentZ + OVERLAY_Z_STEP
}
