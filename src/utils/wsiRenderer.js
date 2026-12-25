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

function contourKey(thresholds) {
  return thresholds ? `contours:${thresholds.join(',')}` : 'contours'
}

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
  let options = { contours: Boolean(predictionTiles.length), viewportStats: false, thresholds: null }
  let overlayThresholds = null
  let batchStarted = false
  let disposed = false
  let indexed = false
  let failed = false
  let frame = 0
  let viewChanged = true
  let regrading = false
  let view
  let imageTiles = []
  let overlayTiles = []
  let statsId = 0
  let statsTimer = 0
  let statsBusy = false
  let nextStats = null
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
      batchStarted = true
      const files = overlappingContours(predictionTiles, tile.bounds, tile.zoom)
      worker.postMessage({ type: 'tile', tile, files, thresholds: overlayThresholds })
    },
  })

  function scheduleDraw() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw)
  }

  function changeView() {
    regrading = false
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
    queueOverlays()
  }

  function queueOverlays() {
    // Freeze the cutoffs for all tiles in this frame, including later loads
    // from the queue. Parent tiles use the same key to keep zooms consistent.
    overlayThresholds = options.thresholds
    batchStarted = false
    overlayTiles = highZoom && options.contours && !failed
      ? visibleTiles(view.bounds, contourKey(overlayThresholds), Math.round(view.zoom), OVERLAY_SIZE, Math.ceil(view.ratio)) : []
    // During wheel bursts, keep compositing the cache, and wait for the
    // destination zoom before asking the worker to rasterize a new level.
    overlays.update(zoomTimer ? [] : overlayTiles)
  }

  function recolor() {
    regrading = true
    queueOverlays()
    scheduleDraw()
  }

  function draw() {
    frame = 0
    if (viewChanged) {
      viewChanged = false
      queueTiles()
    }
    const busy = overlays.pending() || Boolean(zoomTimer && overlayTiles.length)
    if (busy !== pending) {
      pending = busy
      update({ pending })
    }
    // A stationary slide already has a complete canvas. Replace its contours
    // together, so a drag never flashes a blank layer or mixes two cutoffs.
    if (regrading && busy) return
    regrading = false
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
    if (contourKey(overlayThresholds) !== contourKey(options.thresholds)) recolor()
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
    nextStats = null
  }

  // A nearly slide-sized viewport can contain millions of points. During a
  // drag, queue only the newest settings behind a query already in progress.
  function sendStats() {
    if (statsBusy || !nextStats) return
    statsBusy = true
    worker.postMessage(nextStats)
    nextStats = null
  }

  function requestStats(delay = 0) {
    invalidateStats()
    if (!indexed || failed || (!options.viewportStats && !options.thresholds)) return
    const query = () => {
      const bounds = options.viewportStats ? getSlideView(map, image).bounds : null
      nextStats = { type: 'stats', id: statsId, bounds, thresholds: options.thresholds }
      sendStats()
    }
    if (delay) statsTimer = setTimeout(query, delay)
    else query()
  }

  function invalidateViewportStats() {
    if (options.viewportStats) invalidateStats()
  }

  function requestViewportStats() {
    if (options.viewportStats) requestStats(80)
  }

  function receive(data) {
    if (disposed) {
      data.bitmap?.close?.()
      return
    }
    switch (data.type) {
      case 'tile':
        if (data.dabError) {
          if (options.thresholds) {
            setOptions({ ...options, thresholds: null })
            update({ adjustedCounts: null, viewportCounts: null })
          }
          update({ dabAvailable: false, dabError: data.dabError })
        } else if (data.error && data.key.startsWith(`${contourKey(options.thresholds)}/`)) {
          update({ overlayError: true })
        }
        overlays.finish(data.key, data.bitmap)
        break
      case 'progress':
        update({ progress: data.percent })
        break
      case 'ready':
        indexed = true
        update({
          pointState: 'ready', counts: data.counts,
          dabAvailable: Boolean(data.dabAvailable), dabError: data.dabError,
        })
        requestStats()
        break
      case 'stats':
        statsBusy = false
        if (data.id === statsId) {
          const key = options.viewportStats ? 'viewportCounts' : 'adjustedCounts'
          update({ [key]: data.counts, statsThresholds: options.thresholds })
        }
        sendStats()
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
    update({ pointState: 'error', overlayError: true, viewportCounts: null, dabAvailable: false })
    changeView()
  })
  worker.postMessage({
    type: 'open', file: caseData.pointsFile, transform: caseData.pointTransform, colors: GRADE_COLORS,
    dabFile: caseData.dabFile, tileCount: caseData.tileCount, gradeThresholds: caseData.gradeThresholds,
    analysisPoints: caseData.analysisPoints, analysisTiles: caseData.analysisPoints ? predictionTiles : null,
  })

  map.on('move resize', changeView)
  map.on('zoom', zoomChanged)
  map.on('movestart', invalidateViewportStats)
  map.on('moveend resize', requestViewportStats)
  scheduleDraw()

  function setOptions(next) {
    const scopeChanged = options.viewportStats !== next.viewportStats
    const gradesChanged = contourKey(next.thresholds) !== contourKey(options.thresholds)
    const onlyRecolor = gradesChanged && !viewChanged && !zoomTimer && highZoom && options.contours && next.contours
    options = next
    if (gradesChanged) update({ overlayError: false })
    if (scopeChanged) update({ viewportCounts: null, adjustedCounts: null, statsThresholds: null })
    if (scopeChanged || gradesChanged) requestStats()
    if (onlyRecolor) {
      // A dense viewport may take longer to paint than the interval between
      // pointer events. Finish one frame, then use only the latest settings.
      // Reset, panning, and zooming always supersede work immediately.
      if (!regrading || !batchStarted || !next.thresholds) recolor()
    } else {
      if (gradesChanged) overlays.update([])
      changeView()
    }
  }

  return {
    setOptions,
    destroy() {
      disposed = true
      invalidateStats()
      clearTimeout(zoomTimer)
      cancelAnimationFrame(frame)
      map.off('move resize', changeView)
      map.off('zoom', zoomChanged)
      map.off('movestart', invalidateViewportStats)
      map.off('moveend resize', requestViewportStats)
      worker.terminate()
      images.close()
      overlays.close()
    },
  }
}
