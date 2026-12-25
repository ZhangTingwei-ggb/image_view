import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { AlertTriangle, BarChart3, Eye, EyeOff, Loader2, Maximize2 } from 'lucide-react'
import { GRADE_ORDER } from '../utils/annotations'
import { createWsiRenderer } from '../utils/wsiRenderer'
import StatsPanel from './StatsPanel'
import WsiDabBar from './WsiDabBar'

const WIDE_SCREEN = '(min-width: 768px)'

function toStats(values) {
  if (!values) return null
  return {
    total: values.reduce((sum, n) => sum + n, 0),
    counts: Object.fromEntries(GRADE_ORDER.map((key, index) => [key, values[index]])),
  }
}

function WsiStatus({ status, message, contours, count, roi }) {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-[#3b4554] bg-[#28292c] px-2 text-[10px] text-[#9aa6b7] sm:px-3">
      <div className="flex min-w-0 items-center gap-1.5">
        {message ? (
          <>
            <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
            <span className="truncate text-[#e2b07d]" title={message}>{message}</span>
          </>
        ) : status.pointState === 'loading' ? (
          <>
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#8eb5ff]" />
            <span className="truncate">正在读取核坐标 {status.progress}%</span>
            <span className="hidden sm:inline">· 可先浏览切片</span>
          </>
        ) : (
          <>
            <span className="truncate font-mono">{roi ? 'ROI' : '全片'} {count?.toLocaleString()} 个核</span>
            <span className="hidden sm:inline">· 滚轮缩放，拖动平移</span>
          </>
        )}
      </div>
      <span className="flex shrink-0 items-center gap-1.5">
        {status.pending && contours && <Loader2 className="h-3 w-3 animate-spin" />}
        {!contours ? '仅图像' : status.highZoom ? '核轮廓' : '放大查看核轮廓'}
      </span>
    </footer>
  )
}

export default function YoloWsiViewer({ caseData }) {
  const { manifest, summaryCounts, predictionTiles, gradeThresholds } = caseData
  const { image, slide_name: name, stain } = manifest
  const roi = manifest.whole_slide_processed === false
  const mapNodeRef = useRef(null)
  const mapRef = useRef(null)
  const canvasRef = useRef(null)
  const rendererRef = useRef(null)
  const [contours, setContours] = useState(Boolean(predictionTiles.length))
  const [cutoffs, setCutoffs] = useState(gradeThresholds)
  const [scope, setScope] = useState('slide')
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_SCREEN).matches)
  const [statsOpen, setStatsOpen] = useState(wide)
  const [status, setStatus] = useState({
    pointState: 'loading', progress: 0, counts: null, viewportCounts: null,
  })
  const ContourIcon = contours ? Eye : EyeOff
  const viewportStats = scope === 'viewport' && statsOpen
  const thresholds = status.dabAvailable && cutoffs?.some((value, i) => value !== gradeThresholds[i])
    ? cutoffs : null

  const fitView = useCallback(() => {
    mapRef.current?.fitBounds([[0, 0], [image.height, image.width]], {
      padding: [16, 16], animate: false,
    })
  }, [image])

  useEffect(() => {
    const query = window.matchMedia(WIDE_SCREEN)
    const resize = () => {
      setWide(query.matches)
      setStatsOpen(query.matches)
    }
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    const node = mapNodeRef.current
    const map = L.map(node, {
      crs: L.CRS.Simple,
      minZoom: -image.max_level - 5,
      maxZoom: 5,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 105,
      zoomControl: false,
      attributionControl: false,
      keyboard: false,
      zoomAnimation: false,
      trackResize: false,
      maxBounds: L.latLngBounds([0, 0], [image.height, image.width]).pad(0.18),
    })
    mapRef.current = map
    L.control.zoom({ position: 'bottomright', zoomInTitle: '放大', zoomOutTitle: '缩小' }).addTo(map)
    fitView()
    const renderer = createWsiRenderer(map, canvasRef.current, caseData, (patch) => {
      setStatus((current) => ({ ...current, ...patch }))
    })
    rendererRef.current = renderer
    const resize = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    resize.observe(node)
    return () => {
      resize.disconnect()
      renderer.destroy()
      rendererRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [caseData, image, fitView])

  useEffect(() => {
    rendererRef.current?.setOptions({ contours, viewportStats, thresholds })
  }, [contours, viewportStats, thresholds])

  const slideStats = toStats((thresholds ? status.adjustedCounts : null) ?? status.counts ?? summaryCounts)
  const updating = (viewportStats || Boolean(thresholds)) && thresholds?.join() !== status.statsThresholds?.join()
  const mismatch = status.counts && summaryCounts?.some((n, i) => n !== status.counts[i])
  const warnings = [
    status.imageError && '部分图像图块无法读取',
    status.pointState === 'error' && '无法读取核坐标，当前视野统计不可用',
    status.overlayError && '部分标记无法绘制',
    (caseData.missingContours > 0 || status.contourError) && '部分预测轮廓缺失或无法读取',
    mismatch && '汇总与核坐标数量不一致，已按核坐标统计',
  ].filter(Boolean)

  return (
    <div className="relative flex min-h-0 flex-1">
      <section
        className="relative isolate m-1.5 flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#38475d] bg-[#252629] shadow-panel sm:m-3"
        data-wsi-points={status.pointState}
        aria-label="WSI 切片"
      >
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#3b4554] bg-[linear-gradient(180deg,#303134,#2b2c2f)] px-2 sm:px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="hidden h-7 shrink-0 items-center rounded border border-[#e4b577]/20 bg-[#e4b577]/10 px-2 font-mono text-[10px] font-semibold text-[#e9c286] sm:flex">
              IHC
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[11px] font-semibold text-[#e8ebef]" title={name}>
                {name || 'IHC WSI'}
              </h2>
              <p className="mt-0.5 truncate text-[9px] text-[#98a3af]">
                {stain || 'IHC'} · {roi ? 'ROI' : '全片'}
                <span className="hidden min-[480px]:inline">
                  {' '}· {image.width.toLocaleString()} × {image.height.toLocaleString()} px
                  {manifest.target_mpp && ` · ${manifest.target_mpp} μm/px`}
                </span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-[#aab6c7] [--bar-control:26px]">
            <button
              type="button"
              className="bar-button"
              aria-pressed={contours}
              onClick={() => setContours((v) => !v)}
              disabled={!predictionTiles.length}
              title={predictionTiles.length ? '放大后显示预测核轮廓' : '没有可读取的轮廓文件'}
            >
              <ContourIcon />
              核轮廓
            </button>
            <button type="button" className="bar-button bar-icon" onClick={fitView} title="适配整片" aria-label="适配整片">
              <Maximize2 />
            </button>
            {!wide && (
              <button
                type="button"
                className="bar-button bar-icon"
                onClick={() => setStatsOpen((open) => !open)}
                aria-label="展开细胞统计"
                title="细胞统计"
                aria-expanded={statsOpen}
              >
                <BarChart3 />
              </button>
            )}
          </div>
        </header>
        <WsiDabBar
          defaults={gradeThresholds} thresholds={thresholds} onChange={setCutoffs}
          status={status} compact={manifest.version === 2}
        />
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#17191c]">
          <div ref={mapNodeRef} role="application" aria-label="IHC WSI 深度缩放查看器" className="absolute inset-0">
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 z-[450] h-full w-full"
              aria-hidden="true"
            />
          </div>
        </div>
        <WsiStatus status={status} message={warnings.join('；')} contours={contours} count={slideStats?.total} roi={roi} />
      </section>

      {!wide && statsOpen && (
        <button
          type="button"
          className="absolute inset-0 z-10 bg-black/35"
          onClick={() => setStatsOpen(false)}
          aria-label="关闭统计遮罩"
        />
      )}
      <StatsPanel
        groupLabel={name}
        collapsed={!statsOpen}
        onToggleCollapsed={() => setStatsOpen((v) => !v)}
        stats={scope === 'slide' ? slideStats : toStats(status.viewportCounts)}
        wsi={{
          roi, scope, onScopeChange: setScope, stain, updating,
          source: thresholds ? 'DAB 实时分级' : status.counts ? '核坐标统计' : '推理汇总',
          emptyMessage: status.pointState === 'error'
            ? '无法读取核坐标，请检查 points.bin 或 points.geojson。'
            : status.pointState === 'loading'
              ? `正在读取核坐标 ${status.progress}%`
              : '正在统计当前视野…',
        }}
      />
    </div>
  )
}
