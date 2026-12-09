export const CELL_SIZE = 20
export const CELL_PITCH = 21
export const CELL_RADIUS = 3

type MapPoint = { x: number; y: number }

export type MapSelectionArea = {
  left: number
  right: number
  top: number
  bottom: number
}

export const getMapPoint = (
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
): MapPoint | null => {
  const matrix = svg?.getScreenCTM()
  if (!svg || !matrix) return null

  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
  const { x, y, width, height } = svg.viewBox.baseVal
  return {
    x: Math.max(x, Math.min(point.x, x + width)),
    y: Math.max(y, Math.min(point.y, y + height)),
  }
}

export const getSelectionArea = (
  start: MapPoint,
  end: MapPoint,
): MapSelectionArea => ({
  left: Math.min(start.x, end.x),
  right: Math.max(start.x, end.x),
  top: Math.min(start.y, end.y),
  bottom: Math.max(start.y, end.y),
})

export const getSelectionBounds = (
  area: MapSelectionArea | null,
  width: number,
  height: number,
) => {
  if (!area) {
    return { firstColumn: 0, lastColumn: -1, firstRow: 0, lastRow: -1 }
  }

  return {
    firstColumn: Math.max(0, Math.ceil((area.left - CELL_SIZE) / CELL_PITCH)),
    lastColumn: Math.min(width - 1, Math.floor(area.right / CELL_PITCH)),
    firstRow: Math.max(0, Math.ceil((area.top - CELL_SIZE) / CELL_PITCH)),
    lastRow: Math.min(height - 1, Math.floor(area.bottom / CELL_PITCH)),
  }
}
