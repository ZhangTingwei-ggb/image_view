import L from 'leaflet'
import { brushShapeFromPath, polygonFromPoints } from './annotations'

const DRAW_PANE = 'annotationDrawPane'

function ensureDrawPane(map) {
  if (!map.getPane(DRAW_PANE)) {
    map.createPane(DRAW_PANE)
    const pane = map.getPane(DRAW_PANE)
    pane.style.zIndex = '430'
    pane.style.pointerEvents = 'none'
  }
  return map.getPane(DRAW_PANE)
}

/**
 * Wire lasso / brush / eraser drawing onto a Leaflet map.
 * Coordinates are reported in IHC annotation space (image pixels minus the
 * annotation offset), so regions move together with the IHC annotation.
 */
export function attachAnnotationTools(map, options) {
  const {
    tool,
    brushRadius = 24,
    annotationOffset = { x: 0, y: 0 },
    imageOffset = { x: 0, y: 0 },
    imageHeight = 1000,
    imageWidth = 1000,
    onRegion,
    onErase,
    onMaskEdit,
    maskCoordinateMode = false,
    brushColor = '#a78bfa',
    eraseColor = '#f87171',
  } = options

  ensureDrawPane(map)
  const container = map.getContainer()
  const layerGroup = L.layerGroup().addTo(map)
  let tempLayer = null
  let drawing = false
  let erasing = false
  let points = []
  let latlngs = []
  let lastContainerPoint = null
  const scaleNow = () => map.options.crs.scale(map.getZoom())

  const cursor = document.createElement('div')
  cursor.className = 'brush-cursor'
  cursor.style.display = 'none'
  container.appendChild(cursor)

  const toImagePoint = (latlng) => [
    Number(latlng.lng) - (maskCoordinateMode ? imageOffset.x : annotationOffset.x),
    imageHeight - Number(latlng.lat) - (maskCoordinateMode ? imageOffset.y : annotationOffset.y),
  ]

  const brushRadiusScreen = () => Math.max(1.5, brushRadius * scaleNow())

  const updateCursor = (event) => {
    if (!['brush', 'eraser'].includes(tool)) return
    const point = map.mouseEventToContainerPoint(event)
    const radius = brushRadiusScreen()
    cursor.style.display = 'block'
    cursor.style.width = `${radius * 2}px`
    cursor.style.height = `${radius * 2}px`
    cursor.style.left = `${point.x - radius}px`
    cursor.style.top = `${point.y - radius}px`
    cursor.classList.toggle('brush-cursor--eraser', erasing)
  }

  const hideCursor = () => {
    cursor.style.display = 'none'
  }

  const redrawTemp = () => {
    if (tempLayer) {
      layerGroup.removeLayer(tempLayer)
      tempLayer = null
    }
    if (!points.length) return

    if (tool === 'lasso') {
      tempLayer = L.polygon(latlngs, {
        pane: DRAW_PANE,
        color: brushColor,
        weight: 1.6,
        opacity: 0.95,
        dashArray: '5 3',
        fillColor: brushColor,
        fillOpacity: 0.12,
        interactive: false,
      })
    } else {
      const radius = brushRadiusScreen()
      tempLayer = L.polyline(latlngs, {
        pane: DRAW_PANE,
        color: erasing ? eraseColor : brushColor,
        weight: Math.max(2, radius * 2),
        opacity: erasing ? 0.28 : 0.35,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      })
    }
    tempLayer.addTo(layerGroup)
  }

  const finish = () => {
    if (!drawing) return
    drawing = false
    map.dragging.enable()
    hideCursor()

    const captured = points.slice()
    points = []
    latlngs = []
    lastContainerPoint = null
    if (tempLayer) {
      layerGroup.removeLayer(tempLayer)
      tempLayer = null
    }

    if (captured.length === 0) return

    if (onMaskEdit) {
      const meta = { imageWidth, imageHeight }
      if (tool === 'lasso') {
        if (captured.length < 3) return
        onMaskEdit({ kind: 'lasso', points: captured, erase: false, ...meta })
        return
      }
      onMaskEdit({
        kind: 'brush',
        points: captured,
        radius: brushRadius,
        erase: erasing,
        ...meta,
      })
      return
    }

    const scale = scaleNow()
    if (tool === 'lasso') {
      if (captured.length < 3) return
      const geometry = polygonFromPoints(captured, {
        tolerance: 1.2 / Math.max(scale, 0.0001),
        simplifyTolerance: 0.8 / Math.max(scale, 0.0001),
      })
      if (geometry) onRegion?.(geometry, { tool: 'lasso' })
      return
    }

    const geometry = brushShapeFromPath(captured, brushRadius, {
      simplifyTolerance: Math.max(0.25, 0.6 / Math.max(scale, 0.0001)),
    })
    if (!geometry) return
    if (erasing) onErase?.(geometry)
    else onRegion?.(geometry, { tool: 'brush' })
  }

  const cancel = () => {
    if (!drawing) return
    drawing = false
    map.dragging.enable()
    points = []
    latlngs = []
    lastContainerPoint = null
    if (tempLayer) {
      layerGroup.removeLayer(tempLayer)
      tempLayer = null
    }
    hideCursor()
  }

  const handleMouseDown = (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    // Release focus from toolbar inputs so 1–4 / Ctrl+Z keep working after
    // adjusting the brush size.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    erasing =
      tool === 'eraser' || (tool === 'brush' && Boolean(event.altKey))
    drawing = true
    points = []
    latlngs = []
    map.dragging.disable()
    const latlng = map.mouseEventToLatLng(event)
    latlngs.push(latlng)
    points.push(toImagePoint(latlng))
    lastContainerPoint = map.mouseEventToContainerPoint(event)
    redrawTemp()
    updateCursor(event)
    window.addEventListener('mousemove', handleWindowMouseMove)
    window.addEventListener('mouseup', handleWindowMouseUp)
    window.addEventListener('keydown', handleKeyDown)
  }

  const handleWindowMouseMove = (event) => {
    if (!drawing) return
    const containerPoint = map.mouseEventToContainerPoint(event)
    if (
      lastContainerPoint &&
      Math.hypot(
        containerPoint.x - lastContainerPoint.x,
        containerPoint.y - lastContainerPoint.y,
      ) < 1.5
    ) {
      updateCursor(event)
      return
    }
    lastContainerPoint = containerPoint
    const latlng = map.mouseEventToLatLng(event)
    latlngs.push(latlng)
    points.push(toImagePoint(latlng))
    redrawTemp()
    updateCursor(event)
  }

  const handleWindowMouseUp = () => {
    window.removeEventListener('mousemove', handleWindowMouseMove)
    window.removeEventListener('mouseup', handleWindowMouseUp)
    window.removeEventListener('keydown', handleKeyDown)
    finish()
  }

  const handleKeyDown = (event) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    cancel()
  }

  const handleMove = (event) => {
    updateCursor(event)
  }

  const handleLeave = () => {
    if (!drawing) hideCursor()
  }

  const handleZoom = () => {
    if (!drawing) return
    redrawTemp()
  }

  container.addEventListener('mousedown', handleMouseDown)
  container.addEventListener('mousemove', handleMove)
  container.addEventListener('mouseleave', handleLeave)
  map.on('zoom', handleZoom)

  if (tool === 'lasso') {
    container.classList.add('annotation-draw-cursor')
  }

  return {
    destroy() {
      cancel()
      container.removeEventListener('mousedown', handleMouseDown)
      container.removeEventListener('mousemove', handleMove)
      container.removeEventListener('mouseleave', handleLeave)
      map.off('zoom', handleZoom)
      container.classList.remove('annotation-draw-cursor')
      window.removeEventListener('mousemove', handleWindowMouseMove)
      window.removeEventListener('mouseup', handleWindowMouseUp)
      window.removeEventListener('keydown', handleKeyDown)
      if (cursor.parentElement) cursor.parentElement.removeChild(cursor)
      if (map.hasLayer(layerGroup)) map.removeLayer(layerGroup)
      map.dragging.enable()
    },
  }
}
