import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { describeCell } from '../lib/describeCell'
import {
  CELL_PITCH,
  CELL_RADIUS,
  CELL_SIZE,
  getSelectionBounds,
} from '../lib/mapGridGeometry'
import { useMapMarquee } from '../lib/useMapMarquee'
import { MapSelectionPopover } from './MapSelectionPopover'
import type { MapCoordinates, MapDerived } from '@/entities/map'
import { cn } from '@/shared/lib/cn'
import './MapSelection.css'

type MapGridProps = {
  derived: MapDerived
  selectedIndex: number | null
  onSelect: (index: number | null) => void
  onMove: (stepX: number, stepY: number) => void
  onConfirm: () => void
  onClaimMany: (cells: readonly MapCoordinates[]) => Promise<void>
  isClaimingCell: boolean
  claimBar: ReactNode
}

type TooltipPosition = {
  left: number
  top: number
}

const MARKER_SIZE = 6
// Breathing room inside the viewBox so the selection ring is never clipped.
const VIEW_PAD = 2
const TOOLTIP_OFFSET_PX = 8
const TOOLTIP_EDGE_PX = 96

const KEY_STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}

const readCellIndex = (target: EventTarget): number | null => {
  if (!(target instanceof Element)) return null
  const raw = target.closest('[data-index]')
  if (!(raw instanceof HTMLElement || raw instanceof SVGElement)) return null
  const value = raw.dataset.index
  return value === undefined ? null : Number(value)
}

const clamp = (value: number, max: number): number =>
  Math.min(max, Math.max(0, value))

const cellClass = (char: string, isOwned: boolean, isLost: boolean): string => {
  if (isOwned) return 'fill-chart-2'
  if (isLost) return 'fill-chart-2/20 stroke-chart-2'
  if (char === 'w') return 'fill-muted/40'
  return 'fill-muted'
}

export const MapGrid = ({
  derived,
  selectedIndex,
  onSelect,
  onMove,
  onConfirm,
  onClaimMany,
  isClaimingCell,
  claimBar,
}: MapGridProps): JSX.Element => {
  const { width, height, terrain, owned, lost, ownedCosts, costs, available } =
    derived
  const svgRef = useRef<SVGSVGElement | null>(null)
  const regionRef = useRef<HTMLDivElement | null>(null)
  const groupRef = useRef<HTMLDivElement | null>(null)
  const frameRef = useRef<SVGRectElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const batchPendingRef = useRef(false)
  const [isClaimingMany, setIsClaimingMany] = useState(false)
  // Touch taps and mouse drags already handle the gesture before click.
  const handledByPointerRef = useRef(false)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [tooltip, setTooltip] = useState<TooltipPosition | null>(null)

  const {
    selection,
    clear: clearMarquee,
    start: startMarquee,
    move: moveMarquee,
    finish: finishMarquee,
    cancel: cancelMarquee,
  } = useMapMarquee(svgRef, () => {
    handledByPointerRef.current = true
    setHoverIndex(null)
    onSelect(null)
  })

  const activeIndex = selection ? null : (hoverIndex ?? selectedIndex)
  const activeLabel =
    activeIndex === null ? '' : describeCell(derived, activeIndex)

  const viewWidth = width * CELL_PITCH - 1 + VIEW_PAD * 2
  const viewHeight = height * CELL_PITCH - 1 + VIEW_PAD * 2

  const { firstColumn, lastColumn, firstRow, lastRow } = getSelectionBounds(
    selection?.area ?? null,
    width,
    height,
  )
  const { outlines, ownedCount, spent, claimable, claimCost } = useMemo(() => {
    const outlines: ReactNode[] = []
    const claimable: MapCoordinates[] = []
    let claimCost = 0
    let ownedCount = 0
    let spent = 0
    for (let y = firstRow; y <= lastRow; y += 1) {
      for (let x = firstColumn; x <= lastColumn; x += 1) {
        const index = y * width + x
        const spentOnCell = ownedCosts.get(index)
        if (spentOnCell !== undefined) {
          ownedCount += 1
          spent += spentOnCell
        } else if (costs[index] > 0) {
          claimable.push({ x, y })
          claimCost += costs[index]
        }
        outlines.push(
          <rect
            key={index}
            x={x * CELL_PITCH}
            y={y * CELL_PITCH}
            width={CELL_SIZE}
            height={CELL_SIZE}
            rx={CELL_RADIUS}
            strokeWidth={1.5}
            className="fill-primary/10 stroke-primary/40"
          />,
        )
      }
    }
    return { outlines, ownedCount, spent, claimable, claimCost }
  }, [firstColumn, lastColumn, firstRow, lastRow, width, ownedCosts, costs])

  const claimSelected = async (): Promise<void> => {
    if (
      batchPendingRef.current ||
      isClaimingCell ||
      !claimable.length ||
      claimCost > available
    )
      return
    batchPendingRef.current = true
    setIsClaimingMany(true)
    try {
      await onClaimMany(claimable)
    } finally {
      batchPendingRef.current = false
      setIsClaimingMany(false)
    }
  }

  const hasSelection = selection !== null
  useEffect(() => {
    if (!hasSelection) return
    const handleOutsidePointer = (event: globalThis.PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !regionRef.current?.contains(event.target) &&
        !popoverRef.current?.contains(event.target)
      ) {
        clearMarquee()
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointer)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer)
    }
  }, [hasSelection, clearMarquee])

  const cells = useMemo((): ReactNode[] => {
    const nodes: ReactNode[] = []
    for (let index = 0; index < terrain.length; index += 1) {
      const char = terrain[index]
      const x = (index % width) * CELL_PITCH
      const y = Math.floor(index / width) * CELL_PITCH
      const isLost = lost.has(index)
      nodes.push(
        <rect
          key={`cell-${index}`}
          data-index={index}
          x={x}
          y={y}
          width={CELL_SIZE}
          height={CELL_SIZE}
          rx={CELL_RADIUS}
          strokeWidth={isLost ? 1 : 0}
          strokeDasharray={isLost ? '3 2' : undefined}
          className={cellClass(char, owned.has(index), isLost)}
        />,
      )
      if (char !== 'h') continue
      nodes.push(
        <rect
          key={`hard-${index}`}
          x={x + (CELL_SIZE - MARKER_SIZE) / 2}
          y={y + (CELL_SIZE - MARKER_SIZE) / 2}
          width={MARKER_SIZE}
          height={MARKER_SIZE}
          rx={1}
          className="pointer-events-none fill-muted-foreground/60"
        />,
      )
    }
    return nodes
  }, [terrain, width, owned, lost])

  const updateTooltip = useCallback((): void => {
    if (activeIndex === null) {
      setTooltip(null)
      return
    }
    const cell = svgRef.current?.querySelector(`[data-index="${activeIndex}"]`)
    if (!cell) {
      setTooltip(null)
      return
    }
    // Measured, not computed: the viewBox scales the rect with the card width.
    const rect = cell.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    setTooltip({
      left: Math.min(
        Math.max(center, TOOLTIP_EDGE_PX),
        window.innerWidth - TOOLTIP_EDGE_PX,
      ),
      top: rect.top - TOOLTIP_OFFSET_PX,
    })
  }, [activeIndex])

  useLayoutEffect(() => {
    updateTooltip()
  }, [updateTooltip])

  useEffect(() => {
    if (activeIndex === null) return
    window.addEventListener('scroll', updateTooltip, { passive: true })
    window.addEventListener('resize', updateTooltip)
    return () => {
      window.removeEventListener('scroll', updateTooltip)
      window.removeEventListener('resize', updateTooltip)
    }
  }, [activeIndex, updateTooltip])

  // A fingertip covers several cells at this scale, so a touch picks the cell
  // whose centre is nearest the contact point instead of the rect under it.
  const findNearestIndex = useCallback(
    (clientX: number, clientY: number): number | null => {
      const svg = svgRef.current
      if (!svg) return null
      const box = svg.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return null
      // Mirrors `xMidYMid meet`: one uniform scale, content centred.
      const scale = Math.min(box.width / viewWidth, box.height / viewHeight)
      const offsetX = (box.width - viewWidth * scale) / 2
      const offsetY = (box.height - viewHeight * scale) / 2
      const localX = (clientX - box.left - offsetX) / scale - VIEW_PAD
      const localY = (clientY - box.top - offsetY) / scale - VIEW_PAD
      const x = clamp(
        Math.round((localX - CELL_SIZE / 2) / CELL_PITCH),
        width - 1,
      )
      const y = clamp(
        Math.round((localY - CELL_SIZE / 2) / CELL_PITCH),
        height - 1,
      )
      return y * width + x
    },
    [viewWidth, viewHeight, width, height],
  )

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (batchPendingRef.current) return
    handledByPointerRef.current = false
    if (event.pointerType === 'mouse') {
      startMarquee(event)
      return
    }
    clearMarquee()
    // Let touch scroll the page when a gesture starts on the grid.
    const index = findNearestIndex(event.clientX, event.clientY)
    if (index === null) return
    handledByPointerRef.current = true
    onSelect(index === selectedIndex ? null : index)
  }

  const handlePointerOver = useCallback(
    (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType !== 'mouse') return
      setHoverIndex(readCellIndex(event.target))
    },
    [],
  )

  const handlePointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>): void => {
      if (event.pointerType === 'mouse') setHoverIndex(null)
    },
    [],
  )

  const handleClick = useCallback(
    (event: MouseEvent<HTMLDivElement>): void => {
      if (batchPendingRef.current) return
      if (handledByPointerRef.current) {
        handledByPointerRef.current = false
        return
      }
      clearMarquee()
      const index = readCellIndex(event.target)
      if (index === null) {
        onSelect(null)
        return
      }
      onSelect(index === selectedIndex ? null : index)
    },
    [clearMarquee, onSelect, selectedIndex],
  )

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>): void => {
      if (event.key === 'Escape') {
        clearMarquee()
        onSelect(null)
        return
      }
      if (batchPendingRef.current) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        if (!hasSelection) onConfirm()
        return
      }
      const step = KEY_STEPS[event.key]
      if (!step) return
      event.preventDefault()
      clearMarquee()
      onMove(step[0], step[1])
    },
    [clearMarquee, hasSelection, onSelect, onConfirm, onMove],
  )

  const handleBlur = useCallback((): void => {
    setHoverIndex(null)
  }, [])

  const selectionX =
    selectedIndex === null ? 0 : (selectedIndex % width) * CELL_PITCH
  const selectionY =
    selectedIndex === null ? 0 : Math.floor(selectedIndex / width) * CELL_PITCH
  const frame =
    selection && outlines.length
      ? {
          left: firstColumn * CELL_PITCH,
          right: lastColumn * CELL_PITCH + CELL_SIZE,
          top: firstRow * CELL_PITCH,
          bottom: lastRow * CELL_PITCH + CELL_SIZE,
        }
      : selection?.area

  return (
    <div ref={regionRef} className="space-y-2">
      <div
        ref={groupRef}
        role="group"
        tabIndex={0}
        aria-label="Territory map. Arrow keys move the selection, Enter claims the selected cell."
        className={cn(
          // The square grows with the card, but never past the viewport
          // height — a map taller than the screen is not "fully visible".
          'mx-auto w-full max-w-[70vh] select-none rounded-md border p-1',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={moveMarquee}
        onPointerUp={finishMarquee}
        onPointerCancel={cancelMarquee}
        onLostPointerCapture={cancelMarquee}
        onPointerOver={handlePointerOver}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      >
        {/* The whole grid always fits: the viewBox scales it to the card. */}
        <svg
          ref={svgRef}
          viewBox={`${-VIEW_PAD} ${-VIEW_PAD} ${viewWidth} ${viewHeight}`}
          preserveAspectRatio="xMidYMid meet"
          role="presentation"
          className="block aspect-square w-full"
        >
          {cells}
          <g className="pointer-events-none" aria-hidden="true">
            {outlines}
            {frame ? (
              <rect
                ref={frameRef}
                x={frame.left}
                y={frame.top}
                width={Math.max(1, frame.right - frame.left)}
                height={Math.max(1, frame.bottom - frame.top)}
                rx={CELL_RADIUS}
                vectorEffect="non-scaling-stroke"
                strokeWidth={2}
                strokeDasharray="5 4"
                className="map-selection-frame fill-primary/5 stroke-primary"
              />
            ) : null}
          </g>
          {selectedIndex === null ? null : (
            <rect
              x={selectionX - 1}
              y={selectionY - 1}
              width={CELL_SIZE + 2}
              height={CELL_SIZE + 2}
              rx={CELL_RADIUS + 1}
              strokeWidth={2}
              className="pointer-events-none fill-none stroke-foreground"
            />
          )}
        </svg>
      </div>

      {selection && frame ? (
        <MapSelectionPopover
          anchorRef={frameRef}
          popoverRef={popoverRef}
          area={frame}
          dragging={selection.dragging}
          count={outlines.length}
          ownedCount={ownedCount}
          spent={spent}
          claimCount={claimable.length}
          claimCost={claimCost}
          available={available}
          claiming={isClaimingMany}
          claimDisabled={isClaimingMany || isClaimingCell}
          onClaim={claimSelected}
          onClear={() => {
            clearMarquee()
            groupRef.current?.focus({ preventScroll: true })
          }}
        />
      ) : null}

      {/* Keep the grid in place until the captured drag ends. */}
      {!selection || selection.reserveSpace ? (
        <div
          aria-hidden={selection?.dragging}
          className={cn('space-y-2', selection?.dragging && 'invisible')}
        >
          <p className="mx-auto hidden min-h-7 max-w-[70vh] items-center text-xs text-muted-foreground [@media(any-pointer:fine)]:flex">
            Drag with the mouse to count cells.
          </p>
          {claimBar}
        </div>
      ) : null}

      {activeLabel && tooltip ? (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
          style={{ left: tooltip.left, top: tooltip.top }}
        >
          {activeLabel}
        </div>
      ) : null}
    </div>
  )
}
