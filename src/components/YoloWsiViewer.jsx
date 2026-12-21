import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import {
  AlertTriangle,
  Crosshair,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
} from 'lucide-react'

const INDEX_CELL_SIZE = 1024
const DENSITY_CELL_SIZE = 128
const CONTOUR_MIN_ZOOM = -2

function getPointGrade(feature) {
  const grade = Number(feature?.properties?.measurements?.grade)
  if (Number.isInteger(grade) && grade >= 0 && grade <= 3) return grade
  const name = String(feature?.properties?.classification?.name || '')
  if (name.includes('3+')) return 3
  if (name.includes('2+')) return 2
  if (name.includes('1+')) return 1
  return 0
}

function getFeatureCoordinates(feature) {
  if (feature?.geometry?.type !== 'Point') return null
  const coordinates = feature.geometry.coordinates
  if (
    !Array.isArray(coordinates) ||
    !Number.isFinite(Number(coordinates[0])) ||
    !Number.isFinite(Number(coordinates[1]))
  ) {
    return null
  }
  return [Number(coordinates[0]), Number(coordinates[1])]
}

function makePointIndex(featureCollection, manifest) {
  const index = new Map()
  const density = new Map()
  const [originX, originY] = manifest.grid_origin_level0 || [0, 0]
  const [mppX, mppY] = manifest.level0_mpp || [1, 1]
  const targetMpp = Number(manifest.target_mpp) || 1
  let count = 0

  featureCollection?.features?.forEach((feature) => {
    const position = getFeatureCoordinates(feature)
    if (!position) return
    const x = ((position[0] - originX) * mppX) / targetMpp
    const y = ((position[1] - originY) * mppY) / targetMpp
    if (
      x < 0 ||
      y < 0 ||
      x >= manifest.image.width ||
      y >= manifest.image.height
    ) {
      return
    }
    const point = { x, y, grade: getPointGrade(feature) }
    const cellX = Math.floor(x / INDEX_CELL_SIZE)
    const cellY = Math.floor(y / INDEX_CELL_SIZE)
    const key = `${cellX}:${cellY}`
    const cell = index.get(key)
    if (cell) cell.push(point)
    else index.set(key, [point])
    let densityGroup = density.get(key)
    if (!densityGroup) {
      densityGroup = new Map()
      density.set(key, densityGroup)
    }
    const densityKey = `${Math.floor(x / DENSITY_CELL_SIZE)}:${Math.floor(y / DENSITY_CELL_SIZE)}`
    let densityCell = densityGroup.get(densityKey)
    if (!densityCell) {
      densityCell = {
        x: Math.min(
          (Math.floor(x / DENSITY_CELL_SIZE) + 0.5) * DENSITY_CELL_SIZE,
          manifest.image.width - 0.5,
        ),
        y: Math.min(
          (Math.floor(y / DENSITY_CELL_SIZE) + 0.5) * DENSITY_CELL_SIZE,
          manifest.image.height - 0.5,
        ),
        grades: [0, 0, 0, 0],
      }
      densityGroup.set(densityKey, densityCell)
    }
    densityCell.grades[point.grade] += 1
    count += 1
  })

  return { cells: index, density, count }
}

function getVisibleImageBounds(map, imageHeight, imageWidth) {
  const size = map.getSize()
  const topLeft = map.containerPointToLatLng([0, 0])
  const bottomRight = map.containerPointToLatLng([size.x, size.y])
  return {
    left: Math.max(0, Math.min(imageWidth, topLeft.lng)),
    right: Math.max(0, Math.min(imageWidth, bottomRight.lng)),
    top: Math.max(0, Math.min(imageHeight, imageHeight - topLeft.lat)),
    bottom: Math.max(0, Math.min(imageHeight, imageHeight - bottomRight.lat)),
  }
}

function getColor(colors, grade) {
  const value = colors?.[grade] || [100, 180, 230]
  return `rgb(${value[0]}, ${value[1]}, ${value[2]})`
}

function WsiToolbarButton({ active, onClick, label, icon: Icon, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-[9px] transition-colors ${
        active
          ? 'border-[#506b8d] bg-[#283747] text-[#c9dcf2]'
          : 'border-[#3d4652] bg-[#26292e] text-[#7e8997] hover:text-[#c7d2e0]'
      }`}
    >
      <Icon className="h-3 w-3" strokeWidth={1.8} />
      {label}
    </button>
  )
}

export default function YoloWsiViewer({ caseData, fitNonce = 0 }) {
  const mapNodeRef = useRef(null)
  const canvasRef = useRef(null)
  const mapRef = useRef(null)
  const scheduleDrawRef = useRef(null)
  const archiveUrlsRef = useRef(new Set())
  const imageCacheRef = useRef(new Map())
  const contourCacheRef = useRef(new Map())
  const renderEpochRef = useRef(0)
  const pointIndexRef = useRef(null)
  const visibilityRef = useRef({ points: true, contours: true })
  const [showPoints, setShowPoints] = useState(true)
  const [showContours, setShowContours] = useState(true)
  const [pointStatus, setPointStatus] = useState({
    loading: true,
    count: 0,
    error: '',
  })
  const [contourError, setContourError] = useState('')

  const manifest = caseData.manifest
  const image = manifest.image
  const gradeColors = useMemo(() => {
    const source = manifest.grade_colors_rgb || {}
    return ['0', '1+', '2+', '3+'].map((key) => source[key] || [90, 145, 210])
  }, [manifest.grade_colors_rgb])

  visibilityRef.current = { points: showPoints, contours: showContours }

  const fitView = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    map.fitBounds(
      L.latLngBounds(
        [0, 0],
        [Number(image.height) || 1, Number(image.width) || 1],
      ),
      { padding: [18, 18], animate: false },
    )
  }, [image.height, image.width])

  useEffect(() => {
    const mapNode = mapNodeRef.current
    if (!mapNode || mapRef.current) return undefined

    const renderEpoch = ++renderEpochRef.current
    const maxLevel = Number(image.max_level) || 0
    const minZoom = -maxLevel - 5
    const map = L.map(mapNode, {
      crs: L.CRS.Simple,
      minZoom,
      maxZoom: 5,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 105,
      zoomControl: false,
      attributionControl: false,
      keyboard: false,
      doubleClickZoom: true,
      scrollWheelZoom: true,
      touchZoom: true,
      zoomAnimation: false,
    })
    mapRef.current = map
    map.setMaxBounds(
      L.latLngBounds(
        [0, 0],
        [Number(image.height) || 1, Number(image.width) || 1],
      ).pad(0.18),
    )
    L.control
      .zoom({
        position: 'bottomright',
        zoomInTitle: '放大',
        zoomOutTitle: '缩小',
      })
      .addTo(map)

    let frame = 0
    const draw = () => {
      frame = 0
      const canvas = canvasRef.current
      if (!canvas || !mapRef.current) return
      const size = map.getSize()
      const ratio = window.devicePixelRatio || 1
      if (
        canvas.width !== Math.round(size.x * ratio) ||
        canvas.height !== Math.round(size.y * ratio)
      ) {
        canvas.width = Math.round(size.x * ratio)
        canvas.height = Math.round(size.y * ratio)
        canvas.style.width = `${size.x}px`
        canvas.style.height = `${size.y}px`
      }

      const context = canvas.getContext('2d')
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, size.x, size.y)

      const width = Number(image.width) || 1
      const height = Number(image.height) || 1
      const visible = getVisibleImageBounds(map, height, width)
      const zoom = Math.max(minZoom, Math.min(5, map.getZoom()))
      const pyramidZoom = Math.max(
        -maxLevel,
        Math.min(0, Math.round(zoom)),
      )
      const level = maxLevel + pyramidZoom
      const scale = 2 ** -pyramidZoom
      const tileWorldSize = Number(image.tile_size) * scale
      const firstColumn = Math.floor(visible.left / tileWorldSize)
      const lastColumn = Math.floor(Math.max(visible.left, visible.right - 0.01) / tileWorldSize)
      const firstRow = Math.floor(visible.top / tileWorldSize)
      const lastRow = Math.floor(Math.max(visible.top, visible.bottom - 0.01) / tileWorldSize)

      const requestImageTile = (column, row) => {
        const key = `${level}/${column}_${row}.jpg`
        const cached = imageCacheRef.current.get(key)
        if (cached) {
          imageCacheRef.current.delete(key)
          imageCacheRef.current.set(key, cached)
          return cached.image || null
        }
        const location = image.tiles?.[key]
        if (!location) {
          imageCacheRef.current.set(key, { missing: true })
          return null
        }
        const [offset, length] = location
        const entry = { loading: true, image: null }
        imageCacheRef.current.set(key, entry)
        while (imageCacheRef.current.size > 320) {
          const [oldestKey, oldestEntry] =
            imageCacheRef.current.entries().next().value || []
          if (!oldestKey) break
          imageCacheRef.current.delete(oldestKey)
          if (oldestEntry?.url) {
            URL.revokeObjectURL(oldestEntry.url)
            archiveUrlsRef.current.delete(oldestEntry.url)
          }
        }
        caseData.archiveFile
          .slice(Number(offset), Number(offset) + Number(length))
          .arrayBuffer()
          .then((buffer) => {
            const url = URL.createObjectURL(
              new Blob([buffer], { type: 'image/jpeg' }),
            )
            if (imageCacheRef.current.get(key) !== entry) {
              URL.revokeObjectURL(url)
              return
            }
            archiveUrlsRef.current.add(url)
            entry.url = url
            const tileImage = new Image()
            tileImage.onload = () => {
              entry.loading = false
              entry.image = tileImage
              scheduleDrawRef.current?.()
            }
            tileImage.onerror = () => {
              entry.loading = false
              entry.error = true
              scheduleDrawRef.current?.()
            }
            tileImage.src = url
          })
          .catch(() => {
            entry.loading = false
            entry.error = true
          })
        return null
      }

      for (let row = firstRow; row <= lastRow; row += 1) {
        for (let column = firstColumn; column <= lastColumn; column += 1) {
          const tileImage = requestImageTile(column, row)
          if (!tileImage) continue
          const left = column * tileWorldSize
          const top = row * tileWorldSize
          const topLeft = map.latLngToContainerPoint([height - top, left])
          const visibleWidth = Math.max(0, Math.min(tileWorldSize, width - left))
          const visibleHeight = Math.max(0, Math.min(tileWorldSize, height - top))
          const bottomRight = map.latLngToContainerPoint([
            height - top - visibleHeight,
            left + visibleWidth,
          ])
          context.drawImage(
            tileImage,
            0,
            0,
            visibleWidth / scale,
            visibleHeight / scale,
            topLeft.x,
            topLeft.y,
            bottomRight.x - topLeft.x,
            bottomRight.y - topLeft.y,
          )
        }
      }

      const visibility = visibilityRef.current
      if (visibility.points && zoom <= CONTOUR_MIN_ZOOM) {
        const index = pointIndexRef.current
        if (index) {
          const aggregate = zoom < -3
          const cellSize = zoom < -6 ? 5 : 3
          if (aggregate) {
            const screenBuckets = new Map()
            const cellMinX = Math.floor(visible.left / INDEX_CELL_SIZE)
            const cellMaxX = Math.floor(visible.right / INDEX_CELL_SIZE)
            const cellMinY = Math.floor(visible.top / INDEX_CELL_SIZE)
            const cellMaxY = Math.floor(visible.bottom / INDEX_CELL_SIZE)
            for (let cellY = cellMinY; cellY <= cellMaxY; cellY += 1) {
              for (let cellX = cellMinX; cellX <= cellMaxX; cellX += 1) {
                const group = index.density.get(`${cellX}:${cellY}`)
                if (!group) continue
                group.forEach((bucket) => {
                  if (
                    bucket.x < visible.left ||
                    bucket.x > visible.right ||
                    bucket.y < visible.top ||
                    bucket.y > visible.bottom
                  ) {
                    return
                  }
                  const screen = map.latLngToContainerPoint([
                    height - bucket.y,
                    bucket.x,
                  ])
                  const screenKey = `${Math.floor(screen.x / cellSize)}:${Math.floor(screen.y / cellSize)}`
                  let combined = screenBuckets.get(screenKey)
                  if (!combined) {
                    combined = {
                      x: screen.x,
                      y: screen.y,
                      grades: [0, 0, 0, 0],
                    }
                    screenBuckets.set(screenKey, combined)
                  }
                  bucket.grades.forEach((count, grade) => {
                    combined.grades[grade] += count
                  })
                })
              }
            }
            screenBuckets.forEach((bucket) => {
              const total = bucket.grades.reduce(
                (sum, count) => sum + count,
                0,
              )
              if (!total) return
              let dominantGrade = 0
              for (let grade = 1; grade < bucket.grades.length; grade += 1) {
                if (bucket.grades[grade] > bucket.grades[dominantGrade]) {
                  dominantGrade = grade
                }
              }
              context.globalAlpha = Math.min(
                0.9,
                0.24 + Math.log2(total + 1) * 0.12,
              )
              context.fillStyle = getColor(gradeColors, dominantGrade)
              context.beginPath()
              context.arc(
                bucket.x,
                bucket.y,
                Math.min(cellSize, 1 + Math.sqrt(total)),
                0,
                Math.PI * 2,
              )
              context.fill()
            })
            context.globalAlpha = 1
          } else {
            const cellMinX = Math.floor(visible.left / INDEX_CELL_SIZE)
            const cellMaxX = Math.floor(visible.right / INDEX_CELL_SIZE)
            const cellMinY = Math.floor(visible.top / INDEX_CELL_SIZE)
            const cellMaxY = Math.floor(visible.bottom / INDEX_CELL_SIZE)
            for (let cellY = cellMinY; cellY <= cellMaxY; cellY += 1) {
              for (let cellX = cellMinX; cellX <= cellMaxX; cellX += 1) {
                const points = index.cells.get(`${cellX}:${cellY}`) || []
                points.forEach((point) => {
                  if (
                    point.x < visible.left ||
                    point.x > visible.right ||
                    point.y < visible.top ||
                    point.y > visible.bottom
                  ) {
                    return
                  }
                  const screen = map.latLngToContainerPoint([
                    height - point.y,
                    point.x,
                  ])
                  context.fillStyle = getColor(gradeColors, point.grade)
                  context.beginPath()
                  context.arc(screen.x, screen.y, 1.7, 0, Math.PI * 2)
                  context.fill()
                })
              }
            }
          }
        }
      }

      if (visibility.contours && zoom > CONTOUR_MIN_ZOOM) {
        caseData.predictionTiles.forEach((tile) => {
          const tileRight = tile.origin_grid[0] + tile.width
          const tileBottom = tile.origin_grid[1] + tile.height
          if (
            tileRight < visible.left ||
            tile.origin_grid[0] > visible.right ||
            tileBottom < visible.top ||
            tile.origin_grid[1] > visible.bottom
          ) {
            return
          }
          const cached = contourCacheRef.current.get(tile.file)
          if (!cached) {
            const entry = { loading: true, features: [] }
            contourCacheRef.current.set(tile.file, entry)
            while (contourCacheRef.current.size > 48) {
              const [oldestKey] =
                contourCacheRef.current.keys().next().value || []
              if (!oldestKey) break
              contourCacheRef.current.delete(oldestKey)
            }
            tile.fileObject
              ?.text()
              .then((text) => {
                if (
                  renderEpochRef.current !== renderEpoch ||
                  contourCacheRef.current.get(tile.file) !== entry
                ) {
                  return
                }
                const collection = JSON.parse(text)
                contourCacheRef.current.set(tile.file, {
                  loading: false,
                  features: Array.isArray(collection.features)
                    ? collection.features
                    : [],
                })
                scheduleDrawRef.current?.()
              })
              .catch((error) => {
                if (
                  renderEpochRef.current !== renderEpoch ||
                  contourCacheRef.current.get(tile.file) !== entry
                ) {
                  return
                }
                contourCacheRef.current.set(tile.file, {
                  loading: false,
                  error: error instanceof Error ? error.message : String(error),
                  features: [],
                })
                setContourError('部分预测轮廓无法读取')
              })
            return
          }
          contourCacheRef.current.delete(tile.file)
          contourCacheRef.current.set(tile.file, cached)
          if (cached.loading || cached.error) return
          cached.features.forEach((feature) => {
            const geometry = feature.geometry
            const polygons =
              geometry?.type === 'Polygon'
                ? [geometry.coordinates]
                : geometry?.type === 'MultiPolygon'
                  ? geometry.coordinates
                  : []
            if (!polygons.length) return
            context.beginPath()
            polygons.forEach((rings) => {
              rings.forEach((ring) => {
                ring.forEach(([localX, localY], index) => {
                  const point = map.latLngToContainerPoint([
                    height - (tile.origin_grid[1] + localY),
                    tile.origin_grid[0] + localX,
                  ])
                  if (index === 0) context.moveTo(point.x, point.y)
                  else context.lineTo(point.x, point.y)
                })
                context.closePath()
              })
            })
            context.strokeStyle = getColor(
              gradeColors,
              Math.max(0, Math.min(3, Number(feature?.properties?.grade) || 0)),
            )
            context.lineWidth = 1
            context.globalAlpha = 0.9
            context.stroke()
          })
        })
        context.globalAlpha = 1
      }
    }

    const scheduleDraw = () => {
      if (frame) return
      frame = window.requestAnimationFrame(draw)
    }
    scheduleDrawRef.current = scheduleDraw
    map.on('move zoom resize', scheduleDraw)
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
      scheduleDraw()
    })
    resizeObserver.observe(mapNode)
    map.fitBounds(
      L.latLngBounds(
        [0, 0],
        [Number(image.height) || 1, Number(image.width) || 1],
      ),
      { padding: [18, 18], animate: false },
    )
    scheduleDraw()

    return () => {
      renderEpochRef.current += 1
      resizeObserver.disconnect()
      map.off()
      if (frame) window.cancelAnimationFrame(frame)
      scheduleDrawRef.current = null
      map.remove()
      mapRef.current = null
      archiveUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      archiveUrlsRef.current.clear()
      imageCacheRef.current.clear()
      contourCacheRef.current.clear()
    }
  }, [caseData, gradeColors, image, image.height, image.width])

  useEffect(() => {
    fitView()
  }, [fitNonce, fitView])

  useEffect(() => {
    let cancelled = false
    pointIndexRef.current = null
    setPointStatus({ loading: true, count: 0, error: '' })
    caseData.pointsFile
      .text()
      .then((text) => {
        if (cancelled) return
        const collection = JSON.parse(text)
        const index = makePointIndex(collection, manifest)
        pointIndexRef.current = index
        setPointStatus({ loading: false, count: index.count, error: '' })
        scheduleDrawRef.current?.()
      })
      .catch((error) => {
        if (cancelled) return
        setPointStatus({
          loading: false,
          count: 0,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    return () => {
      cancelled = true
    }
  }, [caseData.pointsFile, manifest])

  useEffect(() => {
    scheduleDrawRef.current?.()
  }, [showPoints, showContours])

  const slideSize = manifest.image
  const mpp = manifest.level0_mpp || []
  const roiMode = !manifest.whole_slide_processed

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#38475d] bg-[#252629] shadow-panel">
      <header className="flex min-h-[48px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#3b4554] bg-[linear-gradient(180deg,#303134,#2b2c2f)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-8 shrink-0 items-center justify-center rounded border border-[#e4b577]/20 bg-[#e4b577]/10 font-mono text-[9px] font-semibold text-[#e9c286]">
            IHC
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[11px] font-semibold text-[#e8ebef]">
              {manifest.slide_name || 'IHC WSI'}
            </h2>
            <p className="mt-0.5 truncate font-mono text-[8px] text-[#858e99]">
              {roiMode ? 'ROI 局部推理' : '全片'} · {manifest.stain || 'unknown'} ·{' '}
              {slideSize.width.toLocaleString()} × {slideSize.height.toLocaleString()} px
              {mpp.length ? ` · ${Number(mpp[0]).toFixed(4)} μm/px` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <WsiToolbarButton
            active={showPoints}
            onClick={() => setShowPoints((value) => !value)}
            label="核点"
            icon={showPoints ? Eye : EyeOff}
            title="低倍显示全片核位置和 DAB 分级"
          />
          <WsiToolbarButton
            active={showContours}
            onClick={() => setShowContours((value) => !value)}
            label="核轮廓"
            icon={showContours ? Eye : EyeOff}
            title="放大后显示 YOLO 预测核轮廓"
          />
          <button
            type="button"
            onClick={fitView}
            title="适配整片"
            aria-label="适配整片"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#41464e] bg-[#2c2e33] text-[#8e98a5] transition-colors hover:border-[#53627a] hover:text-[#c7d4e8]"
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#17191c]">
        <div
          ref={mapNodeRef}
          role="application"
          aria-label="IHC WSI 深度缩放查看器"
          className="absolute inset-0"
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute left-0 top-0 z-[450]"
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute left-3 top-3 z-[600] flex max-w-[min(520px,calc(100%-24px))] flex-wrap items-center gap-2 rounded-md border border-[#3a4554] bg-[#1d2127]/92 px-2.5 py-1.5 text-[9px] text-[#adbbce] shadow-md backdrop-blur-sm">
          <Crosshair className="h-3 w-3 shrink-0 text-[#8eb5ff]" />
          <span>滚轮缩放 · 拖动平移</span>
          {pointStatus.loading ? (
            <span className="flex items-center gap-1 text-[#8c9bb0]">
              <Loader2 className="h-3 w-3 animate-spin" />
              正在读取核坐标
            </span>
          ) : pointStatus.error ? (
            <span className="flex items-center gap-1 text-[#e2a36f]">
              <AlertTriangle className="h-3 w-3" />
              核坐标加载失败
            </span>
          ) : (
            <span className="font-mono text-[#9baec8]">
              {pointStatus.count.toLocaleString()} 个核
            </span>
          )}
          {contourError && (
            <span className="flex items-center gap-1 text-[#e2a36f]">
              <AlertTriangle className="h-3 w-3" />
              {contourError}
            </span>
          )}
        </div>
      </div>
      <footer className="flex h-[28px] shrink-0 items-center justify-between border-t border-[#3b4554] bg-[#28292c] px-3 font-mono text-[8px] text-[#737c88]">
        <span>
          低倍核点 · 放大轮廓 · {Number(image.tile_size)} px 金字塔图块
        </span>
        <span>
          {pointStatus.count
            ? `${pointStatus.count.toLocaleString()} nuclei`
            : '— nuclei'}
        </span>
      </footer>
    </section>
  )
}
