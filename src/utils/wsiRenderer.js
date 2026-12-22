import { GRADE_COLORS } from './annotations.js'
import { createWsiOverlay, OVERLAY_SIZE } from './wsiOverlay.js'
import {
  createTileCache,
  drawTiles,
  getSlideView,
  overlappingContours,
  readImageTile,
  visibleTiles,
} from './wsiTiles.js'

const CONTOUR_MIN_ZOOM = -2
const PIXELS_PER_CACHE = 12 * 1024 * 1024

function openOverlay(receive, onError) {
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      const worker = new Worker(new URL('../workers/wsi.worker.js', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = ({ data }) => receive(data)
      worker.onerror = onError
      return worker
    } catch {
      // Some embedded browsers expose Worker but block its construction.
    }
  }
  const overlay = createWsiOverlay(receive, (size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    return canvas
  })
  return {
    postMessage: (data) => setTimeout(() => overlay.receive(data), 0),
    terminate: () => overlay.close(),
  }
}

export function createWsiRenderer(map, canvas, caseData, update) {
  const { manifest: { image }, archiveFile, predictionTiles } = caseData
  const ctx = canvas.getContext('2d')
  const minZoom = -image.max_level
  const overview = visibleTiles({ left: 0, top: 0, right: 1, bottom: 1 },
    'image', minZoom, image.tile_size)[0]
  let options = { contours: Boolean(predictionTiles.length), viewportStats: false }
  let disposed = false
  let indexed = false
  let failed = false
  let frame = 0
  let viewChanged = true
  let view
  let imageTiles = []
  let overlayTiles = []
  let statsId = 0
  let statsTimer = 0
  let zoomTimer = 0
  let pending = false
  let highZoom = false

  const images = createTileCache({
    limit: Math.floor(PIXELS_PER_CACHE / image.tile_size ** 2),
    concurrency: 8,
    onChange: scheduleDraw,
    load(tile, finish) {
      readImageTile(archiveFile, image, tile)
        .then((bitmap) => finish(tile.key, bitmap))
        .catch(() => {
          if (!disposed) update({ imageError: true })
          finish(tile.key, null)
        })
    },
  })

  const overlays = createTileCache({
    limit: Math.floor(PIXELS_PER_CACHE / OVERLAY_SIZE ** 2),
    concurrency: 1,
    onChange: scheduleDraw,
    load(tile) {
      const files = overlappingContours(predictionTiles, tile.bounds, tile.zoom)
      worker.postMessage({ type: 'tile', tile, files })
    },
  })

  function scheduleDraw() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw)
  }

  function changeView() {
    viewChanged = true
    scheduleDraw()
  }

  function queueTiles() {
    view = getSlideView(map, image)
    const zoom = Math.round(view.zoom)
    const level = Math.max(minZoom, Math.min(0, zoom))
    imageTiles = visibleTiles(view.bounds, 'image', level, image.tile_size)
    images.update(level === minZoom ? imageTiles : [overview, ...imageTiles])

    const showDetail = view.zoom > CONTOUR_MIN_ZOOM
    if (showDetail !== highZoom) {
      highZoom = showDetail
      update({ highZoom })
    }
    overlayTiles = highZoom && options.contours && !failed
      ? visibleTiles(view.bounds, 'contours', zoom, OVERLAY_SIZE, Math.ceil(view.ratio)) : []
    // During wheel bursts, keep compositing the cache, and wait for the
    // destination zoom before asking the worker to rasterize a new level.
    overlays.update(zoomTimer ? [] : overlayTiles)
  }

  function draw() {
    frame = 0
    if (viewChanged) {
      viewChanged = false
      queueTiles()
    }
    if (canvas.width !== view.width || canvas.height !== view.height) {
      canvas.width = view.width
      canvas.height = view.height
    }
    const scale = view.scale * view.ratio
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(-view.x * scale, -view.y * scale, image.width * scale, image.height * scale)
    ctx.clip()
    drawTiles(ctx, images, imageTiles, view, minZoom)
    drawTiles(ctx, overlays, overlayTiles, view, Math.round(view.zoom) - 1)
    ctx.restore()
    const busy = overlays.pending() || Boolean(zoomTimer && overlayTiles.length)
    if (busy !== pending) {
      pending = busy
      update({ pending })
    }
  }

  function zoomChanged() {
    clearTimeout(zoomTimer)
    zoomTimer = 0
    if (options.contours && map.getZoom() > CONTOUR_MIN_ZOOM) {
      zoomTimer = setTimeout(() => {
        zoomTimer = 0
        changeView()
      }, 85)
    }
    changeView()
  }

  function invalidateStats() {
    statsId++
    clearTimeout(statsTimer)
  }

  function requestStats() {
    invalidateStats()
    if (!options.viewportStats || !indexed || failed) return
    statsTimer = setTimeout(() => {
      const { bounds } = getSlideView(map, image)
      worker.postMessage({ type: 'stats', id: statsId, bounds })
    }, 80)
  }

  function receive(data) {
    if (disposed) {
      data.bitmap?.close?.()
      return
    }
    switch (data.type) {
      case 'tile':
        overlays.finish(data.key, data.bitmap)
        if (data.error) update({ overlayError: true })
        break
      case 'progress':
        update({ progress: data.percent })
        break
      case 'ready':
        indexed = true
        update({ pointState: 'ready', counts: data.counts })
        requestStats()
        break
      case 'stats':
        if (data.id === statsId) update({ viewportCounts: data.counts })
        break
      case 'pointError':
        update({ pointState: 'error' })
        break
      case 'contourError':
        update({ contourError: true })
        break
    }
  }

  const worker = openOverlay(receive, () => {
    if (disposed) return
    failed = true
    invalidateStats()
    update({ pointState: 'error', overlayError: true, viewportCounts: null })
    changeView()
  })
  worker.postMessage({
    type: 'open', file: caseData.pointsFile, transform: caseData.pointTransform, colors: GRADE_COLORS,
  })

  map.on('move resize', changeView)
  map.on('zoom', zoomChanged)
  map.on('movestart', invalidateStats)
  map.on('moveend resize', requestStats)
  scheduleDraw()

  return {
    setOptions(next) {
      const changed = options.viewportStats !== next.viewportStats
      options = next
      if (changed) {
        update({ viewportCounts: null })
        requestStats()
      }
      changeView()
    },
    destroy() {
      disposed = true
      invalidateStats()
      clearTimeout(zoomTimer)
      cancelAnimationFrame(frame)
      map.off('move resize', changeView)
      map.off('zoom', zoomChanged)
      map.off('movestart', invalidateStats)
      map.off('moveend resize', requestStats)
      worker.terminate()
      images.close()
      overlays.close()
    },
  }
}
