import {
  useCallback,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react'
import {
  getMapPoint,
  getSelectionArea,
  type MapSelectionArea,
} from './mapGridGeometry'

const DRAG_THRESHOLD_PX = 4

type Drag = {
  pointerId: number
  target: Element
  origin: { x: number; y: number }
  clientX: number
  clientY: number
  started: boolean
  reserveSpace: boolean
}

type Selection = {
  area: MapSelectionArea
  dragging: boolean
  reserveSpace: boolean
}

export const useMapMarquee = (
  svgRef: RefObject<SVGSVGElement>,
  onDragStart: () => void,
) => {
  const dragRef = useRef<Drag | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)

  const clear = useCallback((): void => {
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.target.hasPointerCapture(drag.pointerId)) {
      drag.target.releasePointerCapture(drag.pointerId)
    }
    setSelection(null)
  }, [])

  const start = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || !(event.target instanceof Element)) return
    const origin = getMapPoint(svgRef.current, event.clientX, event.clientY)
    if (!origin) return

    // Capture on the original cell so a press without a drag still clicks it.
    event.target.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      target: event.target,
      origin,
      clientX: event.clientX,
      clientY: event.clientY,
      started: false,
      reserveSpace: selection === null,
    }
  }

  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!drag.started) {
      const distance = Math.hypot(
        event.clientX - drag.clientX,
        event.clientY - drag.clientY,
      )
      if (distance < DRAG_THRESHOLD_PX) return
    }

    const point = getMapPoint(svgRef.current, event.clientX, event.clientY)
    if (!point) return
    if (!drag.started) {
      drag.started = true
      onDragStart()
    }
    setSelection({
      area: getSelectionArea(drag.origin, point),
      dragging: true,
      reserveSpace: drag.reserveSpace,
    })
  }

  const finish = (event: PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    move(event)
    dragRef.current = null
    if (drag.started) {
      setSelection((current) =>
        current ? { ...current, dragging: false, reserveSpace: false } : null,
      )
    }
  }

  const cancel = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragRef.current?.pointerId === event.pointerId) clear()
  }

  return { selection, clear, start, move, finish, cancel }
}
