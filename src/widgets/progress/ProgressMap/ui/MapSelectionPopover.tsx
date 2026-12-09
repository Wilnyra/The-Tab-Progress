import { X } from 'lucide-react'
import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { MapSelectionArea } from '../lib/mapGridGeometry'
import { formatCellCount } from '@/entities/map'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/Button'

type Props = {
  anchorRef: RefObject<SVGRectElement>
  popoverRef: RefObject<HTMLDivElement>
  area: MapSelectionArea
  dragging: boolean
  count: number
  ownedCount: number
  spent: number
  claimCount: number
  claimCost: number
  available: number
  claiming: boolean
  claimDisabled: boolean
  onClaim: () => void
  onClear: () => void
}

const EDGE = 12
const GAP = 10
const credits = (count: number): string =>
  `${count} ${count === 1 ? 'credit' : 'credits'}`

export const MapSelectionPopover = ({
  anchorRef,
  popoverRef,
  area,
  dragging,
  count,
  ownedCount,
  spent,
  claimCount,
  claimCost,
  available,
  claiming,
  claimDisabled,
  onClaim,
  onClear,
}: Props): JSX.Element => {
  const [position, setPosition] = useState<{
    left: number
    top: number
  } | null>(null)

  const updatePosition = useCallback((): void => {
    const anchor = anchorRef.current?.getBoundingClientRect()
    const popup = popoverRef.current?.getBoundingClientRect()
    if (!anchor || !popup) return

    const viewport = document.documentElement
    const rightEdge = viewport.clientWidth
    const bottomEdge = viewport.clientHeight
    if (anchor.bottom < 0 || anchor.top > bottomEdge) {
      setPosition(null)
      return
    }

    const right = anchor.right + GAP
    const left = anchor.left - GAP - popup.width
    const below = anchor.bottom + GAP
    const above = anchor.top - GAP - popup.height
    let x = right
    let y = anchor.top
    if (right + popup.width > rightEdge - EDGE) {
      if (left >= EDGE) {
        x = left
      } else {
        x = anchor.right - popup.width
        y = below + popup.height <= bottomEdge - EDGE ? below : above
        if (y < EDGE) y = anchor.bottom - popup.height - GAP
      }
    }

    const next = {
      left: Math.max(EDGE, Math.min(x, rightEdge - popup.width - EDGE)),
      top: Math.max(EDGE, Math.min(y, bottomEdge - popup.height - EDGE)),
    }
    setPosition((previous) =>
      previous?.left === next.left && previous.top === next.top
        ? previous
        : next,
    )
  }, [anchorRef, popoverRef])

  useLayoutEffect(updatePosition, [area, dragging, updatePosition])

  useLayoutEffect(() => {
    const observer = new ResizeObserver(updatePosition)
    const svg = anchorRef.current?.ownerSVGElement
    if (svg) observer.observe(svg)
    if (popoverRef.current) observer.observe(popoverRef.current)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, { capture: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, { capture: true })
    }
  }, [anchorRef, popoverRef, updatePosition])

  const shortfall = claimCost - available

  return createPortal(
    <div
      ref={popoverRef}
      role="group"
      aria-label="Map selection"
      className={cn(
        'fixed z-50 max-h-[calc(100%-24px)] w-max max-w-[calc(100%-24px)] overflow-auto rounded-lg border bg-popover p-3 text-popover-foreground shadow-md',
        (dragging || position === null) && 'pointer-events-none',
        position === null && 'invisible',
      )}
      style={position ?? { left: EDGE, top: EDGE }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClear()
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <div role="status" aria-live={dragging ? 'off' : 'polite'}>
          <p className="text-sm font-semibold tabular-nums">
            {formatCellCount(count)} selected
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {ownedCount} owned · {credits(spent)} spent
          </p>
        </div>
        {dragging ? null : (
          <button
            type="button"
            className="-mr-1 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Clear map selection"
            onClick={onClear}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {!dragging && claimCount > 0 ? (
        <div className="mt-2 space-y-1">
          <Button
            type="button"
            size="sm"
            className="h-auto min-h-8 w-full whitespace-normal"
            onClick={onClaim}
            disabled={claimDisabled || shortfall > 0}
          >
            {claiming
              ? 'Claiming…'
              : `Claim ${formatCellCount(claimCount)} · ${credits(claimCost)}`}
          </Button>
          {shortfall > 0 ? (
            <p className="text-xs text-muted-foreground">
              Need {shortfall} more {shortfall === 1 ? 'credit' : 'credits'}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>,
    document.body,
  )
}
