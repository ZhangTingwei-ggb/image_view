import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import {
  AlertTriangle,
  EyeOff,
  ImageOff,
  Layers3,
  Loader2,
  Maximize2,
  Move3d,
  RotateCcw,
} from 'lucide-react'
import { countGeoJSONFeatures, toLeafletGeoJSON } from '../utils/geojson'
import {
  annotationPathStyle,
  annotationPointStyle,
} from '../utils/classificationColor'
import { ANNOTATION_META, LAYER_PANE_IDS } from './annotationTheme'
import { attachAnnotationTools } from '../utils/annotationTools'
import {
  gradePathStyle,
  MANUAL_REGION_COLOR,
} from '../utils/annotations'

const EMPTY_OFFSET = Object.freeze({ x: 0, y: 0 })
const EMPTY_REGIONS = Object.freeze([])
const EMPTY_GRADES = Object.freeze({})
const EMPTY_KEYS = Object.freeze([])

const OVERLAY_IMAGE_PANES = {
  he: 'overlayHeImagePane',
  ihc: 'overlayIhcImagePane',
}

const IMAGE_META = {
  he: {
    label: 'HE 图像',
    short: 'HE',
    dotClass: 'bg-[#ffea00]',
    accent: '#ffea00',
    track: 'rgba(255,234,0,0.95)',
  },
  ihc: {
    label: 'IHC 图像',
    short: 'IHC',
    dotClass: 'bg-[#5be4ae]',
    accent: '#65e6b2',
    track: 'rgba(101,230,178,0.95)',
  },
}

function formatSigned(value) {
  return `${value >= 0 ? '+' : ''}${value}`
}

function formatCoordinate(value) {
  if (value === null || value === undefined) return '—'
  return Number(value).toFixed(1)
}

function imageBounds(image) {
  if (!image?.url) return null
  return L.latLngBounds(
    [0, 0],
    [Number(image.height) || 1000, Number(image.width) || 1000],
  )
}

function sliderBackground(value, color) {
  const percent = Math.max(0, Math.min(100, value))
  return `linear-gradient(to right, ${color} 0%, ${color} ${percent}%, rgba(255,255,255,0.12) ${percent}%, rgba(255,255,255,0.12) 100%)`
}

function OverlayViewer({
  heImageFile,
  ihcImageFile,
  annotationLayers = [],
  annotationOffsets = {},
  imageOffset = EMPTY_OFFSET,
  heOpacity = 0.7,
  ihcOpacity = 0.7,
  onOpacityChange,
  activeTarget = 'image',
  activeOffset = EMPTY_OFFSET,
  fitNonce,
  onResetOffset,
  onToggleAnnotationLayer,
  annotation = null,
  annotationFillOpacity = 0,
  maskFile = null,
  maskVisible = false,
  maskOpacity = 0.45,
}) {
  const mapNodeRef = useRef(null)
  const mapRef = useRef(null)
  const heImageLayerRef = useRef(null)
  const ihcImageLayerRef = useRef(null)
  const maskLayerRef = useRef(null)
  const annotationLayerRefs = useRef({})
  const annotationRendererRefs = useRef({})
  const cursorFrameRef = useRef(0)
  const referenceHeightRef = useRef(null)
  const fillOpacityRef = useRef(annotationFillOpacity)
  fillOpacityRef.current = annotationFillOpacity
  const manualLayerRef = useRef(null)
  const manualRendererRef = useRef(null)
  const gradeLayerRef = useRef(null)
  const gradeRendererRef = useRef(null)
  const gradePathsRef = useRef(new Map())
  const prevGradesRef = useRef({})
  const gradingRef = useRef(false)
  const [mapReady, setMapReady] = useState(false)
  const [cursor, setCursor] = useState(null)
  const [zoom, setZoom] = useState(-1)
  const [imageStates, setImageStates] = useState({
    he: { url: null, state: 'empty' },
    ihc: { url: null, state: 'empty' },
  })

  const heImage = heImageFile?.image || null
  const ihcImage = ihcImageFile?.image || null
  const referenceImage = heImage || ihcImage
  const referenceHeight = referenceImage?.height || null
  referenceHeightRef.current = referenceHeight

  const heError = heImageFile?.error || null
  const ihcError = ihcImageFile?.error || null
  const heLoading = Boolean(heImageFile?.loading) && !heError
  const ihcLoading = Boolean(ihcImageFile?.loading) && !ihcError

  const stateFor = (side, image) => {
    if (!image?.url) return 'empty'
    const entry = imageStates[side]
    return entry.url === image.url ? entry.state : 'loading'
  }
  const heState = stateFor('he', heImage)
  const ihcState = stateFor('ihc', ihcImage)
  const anyImageError = heState === 'error' || ihcState === 'error'

  const availableLayers = useMemo(
    () => annotationLayers.filter((layer) => Boolean(layer.file)),
    [annotationLayers],
  )
  const layerDetails = useMemo(
    () =>
      availableLayers.map((layer) => ({
        ...layer,
        featureCount: countGeoJSONFeatures(layer.file?.geojson),
        loading: Boolean(layer.file?.loading) && !layer.file?.error,
        error: layer.file?.error || null,
        dataReady: Boolean(layer.file?.geojson),
      })),
    [availableLayers],
  )
  const layerDataSignature = annotationLayers
    .map(
      (layer) =>
        `${layer.key}:${layer.visible ? 1 : 0}:${layer.file?.id || 'none'}:${
          layer.file?.error
            ? 'error'
            : layer.file?.geojson
              ? 'ready'
              : layer.file?.loading
                ? 'loading'
                : 'empty'
        }`,
    )
    .join('|')
  const activeLayerCount = layerDetails.filter(
    (layer) => layer.visible && layer.dataReady,
  ).length
  const annotationError = layerDetails.find((layer) => layer.error)?.error

  const heAnnotationHeight =
    heImage?.height || ihcImage?.height || referenceHeight || 1000
  const heightFor = (side) =>
    side === 'he'
      ? heAnnotationHeight
      : ihcImage?.height || heImage?.height || 1000

  const annotationRegions = annotation?.regions || EMPTY_REGIONS
  const annotationGrades = annotation?.grades || EMPTY_GRADES
  const annotationAutoGrades = annotation?.autoGrades || EMPTY_GRADES
  const annotationKeys = annotation?.featureKeys || EMPTY_KEYS
  const showGrades = Boolean(annotation?.showGrades)
  const annotationTool = annotation?.active ? annotation.tool : 'pointer'
  const canGradeCells = annotation?.active && annotationTool === 'cell'
  // Grading needs visible colors, so the cell tool forces the grade layer on.
  const gradeDisplay = showGrades || canGradeCells
  const annotationRef = useRef(annotation)
  annotationRef.current = annotation
  const gradesRef = useRef(annotationGrades)
  gradesRef.current = annotationGrades
  const autoGradesRef = useRef(annotationAutoGrades)
  autoGradesRef.current = annotationAutoGrades
  const prevAutoGradesRef = useRef(annotationAutoGrades)
  const ihcLayer = useMemo(
    () => annotationLayers.find((layer) => layer.key === 'ihc') || null,
    [annotationLayers],
  )
  const ihcLayerData = ihcLayer?.file?.geojson || null

  useEffect(() => {
    if (!mapNodeRef.current || mapRef.current) return undefined

    const map = L.map(mapNodeRef.current, {
      crs: L.CRS.Simple,
      minZoom: -6,
      maxZoom: 5,
      zoomSnap: 0.05,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 105,
      zoomControl: false,
      attributionControl: false,
      keyboard: false,
      doubleClickZoom: true,
      scrollWheelZoom: true,
      touchZoom: true,
      zoomAnimation: true,
      preferCanvas: false,
    })

    mapRef.current = map

    map.createPane('overlayBasePane')
    const basePane = map.getPane('overlayBasePane')
    basePane.style.zIndex = '150'
    basePane.style.pointerEvents = 'none'

    ;['he', 'ihc'].forEach((side, index) => {
      map.createPane(OVERLAY_IMAGE_PANES[side])
      const pane = map.getPane(OVERLAY_IMAGE_PANES[side])
      pane.style.zIndex = String(200 + index)
      pane.style.pointerEvents = 'none'
      pane.style.willChange = 'transform'
    })

    ;['he', 'ihc'].forEach((layerKey, index) => {
      map.createPane(LAYER_PANE_IDS[layerKey])
      const pane = map.getPane(LAYER_PANE_IDS[layerKey])
      pane.style.zIndex = String(410 + index)
      pane.style.pointerEvents = 'none'
      pane.style.willChange = 'transform'
    })

    // Tumor mask sits above both slide images and below vector annotations.
    map.createPane('maskPane')
    const maskPane = map.getPane('maskPane')
    maskPane.style.zIndex = '300'
    maskPane.style.pointerEvents = 'none'
    maskPane.style.willChange = 'transform'

    map.setView([500, 500], -1, { animate: false })
    L.control
      .zoom({
        position: 'bottomright',
        zoomInTitle: '放大',
        zoomOutTitle: '缩小',
      })
      .addTo(map)

    const handleZoom = () => setZoom(map.getZoom())

    const handleMouseMove = (event) => {
      if (cursorFrameRef.current) return
      cursorFrameRef.current = window.requestAnimationFrame(() => {
        cursorFrameRef.current = 0
        const height = referenceHeightRef.current
        setCursor({
          x: event.latlng.lng,
          y: height ? height - event.latlng.lat : event.latlng.lat,
        })
      })
    }

    const handleMouseOut = () => {
      if (cursorFrameRef.current) {
        window.cancelAnimationFrame(cursorFrameRef.current)
        cursorFrameRef.current = 0
      }
      setCursor(null)
    }

    map.on('zoomend', handleZoom)
    map.on('mousemove', handleMouseMove)
    map.on('mouseout', handleMouseOut)

    setZoom(map.getZoom())
    setMapReady(true)

    const resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (mapRef.current) mapRef.current.invalidateSize({ pan: false })
      })
    })
    resizeObserver.observe(mapNodeRef.current)

    return () => {
      resizeObserver.disconnect()
      if (cursorFrameRef.current) {
        window.cancelAnimationFrame(cursorFrameRef.current)
      }
      cursorFrameRef.current = 0
      map.off()
      map.remove()
      mapRef.current = null
      heImageLayerRef.current = null
      ihcImageLayerRef.current = null
      maskLayerRef.current = null
      annotationLayerRefs.current = {}
      annotationRendererRefs.current = {}
      manualLayerRef.current = null
      gradeLayerRef.current = null
      manualRendererRef.current = null
      gradeRendererRef.current = null
      gradingRef.current = false
      setMapReady(false)
    }
  }, [])

  // White light-box base so two semi-transparent images do not darken each
  // other into mud.
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    const bounds = imageBounds(referenceImage)
    if (!bounds) return undefined

    const rect = L.rectangle(bounds, {
      pane: 'overlayBasePane',
      stroke: false,
      fillColor: '#f7f6f2',
      fillOpacity: 1,
      interactive: false,
    })
    rect.addTo(map)
    return () => {
      if (map.hasLayer(rect)) map.removeLayer(rect)
    }
  }, [mapReady, referenceImage?.url, referenceImage?.width, referenceImage?.height])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined

    if (heImageLayerRef.current) {
      map.removeLayer(heImageLayerRef.current)
      heImageLayerRef.current = null
    }
    if (!heImage?.url) {
      setImageStates((current) => ({ ...current, he: { url: null, state: 'empty' } }))
      return undefined
    }

    setImageStates((current) => ({
      ...current,
      he: { url: heImage.url, state: 'loading' },
    }))
    const bounds = imageBounds(heImage)
    const layer = L.imageOverlay(heImage.url, bounds, {
      pane: OVERLAY_IMAGE_PANES.he,
      interactive: false,
      opacity: heOpacity,
      className: 'overlay-image overlay-image--he',
      alt: heImageFile?.name || 'HE 图像',
    })
    layer.on('load', () => {
      if (heImageLayerRef.current === layer) {
        setImageStates((current) => ({
          ...current,
          he: { url: heImage.url, state: 'ready' },
        }))
      }
    })
    layer.on('error', () => {
      if (heImageLayerRef.current === layer) {
        setImageStates((current) => ({
          ...current,
          he: { url: heImage.url, state: 'error' },
        }))
      }
    })
    layer.addTo(map)
    heImageLayerRef.current = layer

    return () => {
      if (heImageLayerRef.current === layer) heImageLayerRef.current = null
      if (map.hasLayer(layer)) map.removeLayer(layer)
    }
    // heOpacity is applied by the setOpacity effect below so changing a slider
    // never reloads the TIFF.
  }, [mapReady, heImage?.url, heImage?.width, heImage?.height, heImageFile?.name])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined

    if (ihcImageLayerRef.current) {
      map.removeLayer(ihcImageLayerRef.current)
      ihcImageLayerRef.current = null
    }
    if (!ihcImage?.url) {
      setImageStates((current) => ({
        ...current,
        ihc: { url: null, state: 'empty' },
      }))
      return undefined
    }

    setImageStates((current) => ({
      ...current,
      ihc: { url: ihcImage.url, state: 'loading' },
    }))
    const bounds = imageBounds(ihcImage)
    const layer = L.imageOverlay(ihcImage.url, bounds, {
      pane: OVERLAY_IMAGE_PANES.ihc,
      interactive: false,
      opacity: ihcOpacity,
      className: 'overlay-image overlay-image--ihc',
      alt: ihcImageFile?.name || 'IHC 图像',
    })
    layer.on('load', () => {
      if (ihcImageLayerRef.current === layer) {
        setImageStates((current) => ({
          ...current,
          ihc: { url: ihcImage.url, state: 'ready' },
        }))
      }
    })
    layer.on('error', () => {
      if (ihcImageLayerRef.current === layer) {
        setImageStates((current) => ({
          ...current,
          ihc: { url: ihcImage.url, state: 'error' },
        }))
      }
    })
    layer.addTo(map)
    ihcImageLayerRef.current = layer

    return () => {
      if (ihcImageLayerRef.current === layer) ihcImageLayerRef.current = null
      if (map.hasLayer(layer)) map.removeLayer(layer)
    }
  }, [mapReady, ihcImage?.url, ihcImage?.width, ihcImage?.height, ihcImageFile?.name])

  useEffect(() => {
    heImageLayerRef.current?.setOpacity(heOpacity)
  }, [heOpacity, mapReady, heImage?.url])

  useEffect(() => {
    ihcImageLayerRef.current?.setOpacity(ihcOpacity)
  }, [ihcOpacity, mapReady, ihcImage?.url])

  // Tumor mask overlay, aligned to the HE/reference image grid.
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    if (maskLayerRef.current && map.hasLayer(maskLayerRef.current)) {
      map.removeLayer(maskLayerRef.current)
      maskLayerRef.current = null
    }
    if (!maskVisible || !maskFile?.image?.url || !referenceImage?.url) {
      return undefined
    }

    const layer = L.imageOverlay(maskFile.image.url, imageBounds(referenceImage), {
      pane: 'maskPane',
      interactive: false,
      opacity: maskOpacity,
      className: 'tumor-mask-overlay',
      alt: '肿瘤组织 mask',
    })
    layer.addTo(map)
    maskLayerRef.current = layer

    return () => {
      if (maskLayerRef.current === layer) maskLayerRef.current = null
      if (map.hasLayer(layer)) map.removeLayer(layer)
    }
  }, [
    mapReady,
    maskVisible,
    maskFile?.image?.url,
    referenceImage?.url,
    referenceImage?.width,
    referenceImage?.height,
  ])

  useEffect(() => {
    maskLayerRef.current?.setOpacity(maskOpacity)
  }, [maskOpacity])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    const bounds = imageBounds(referenceImage)
    if (!bounds) {
      map.setMaxBounds(null)
      return undefined
    }

    map.setMaxBounds(bounds.pad(0.85))
    map.fitBounds(bounds, { padding: [12, 12], animate: false })
    setZoom(map.getZoom())
    window.requestAnimationFrame(() => {
      if (mapRef.current) mapRef.current.invalidateSize({ pan: false })
    })
    return undefined
  }, [
    mapReady,
    referenceImage?.url,
    referenceImage?.width,
    referenceImage?.height,
    fitNonce,
  ])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined

    const removeExistingLayers = () => {
      Object.entries(annotationLayerRefs.current).forEach(([key, layer]) => {
        if (layer && map.hasLayer(layer)) map.removeLayer(layer)
        annotationLayerRefs.current[key] = null
      })
    }

    removeExistingLayers()
    if (!referenceImage?.url) return removeExistingLayers

    annotationLayers.forEach((layer) => {
      if (!layer.visible || !layer.file?.geojson) return
      if (layer.key === 'ihc' && gradeDisplay) return
      const palette = ANNOTATION_META[layer.key] || ANNOTATION_META.ihc
      const paneId = LAYER_PANE_IDS[layer.key] || LAYER_PANE_IDS.ihc
      let renderer = annotationRendererRefs.current[layer.key]
      if (!renderer) {
        renderer = L.svg({ pane: paneId, padding: 1.2 })
        renderer.addTo(map)
        annotationRendererRefs.current[layer.key] = renderer
      }
      const geo = L.geoJSON(
        toLeafletGeoJSON(layer.file.geojson, {
          imageHeight: heightFor(layer.key),
        }),
        {
          pane: paneId,
          renderer,
          interactive: false,
          className: 'annotation-path',
          style: (feature) =>
            annotationPathStyle(feature, palette, fillOpacityRef.current),
          pointToLayer: (feature, latlng) =>
            L.circleMarker(latlng, {
              pane: paneId,
              renderer,
              ...annotationPointStyle(feature, palette, fillOpacityRef.current),
            }),
        },
      )
      geo.addTo(map)
      annotationLayerRefs.current[layer.key] = geo
    })

    return removeExistingLayers
  }, [
    mapReady,
    referenceImage?.url,
    heAnnotationHeight,
    ihcImage?.height,
    layerDataSignature,
    annotationLayers,
    gradeDisplay,
  ])

  // Hand-drawn tumor regions.
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    if (manualLayerRef.current && map.hasLayer(manualLayerRef.current)) {
      map.removeLayer(manualLayerRef.current)
      manualLayerRef.current = null
    }
    if (!referenceImage?.url || !annotationRegions.length) return undefined

    const paneId = LAYER_PANE_IDS.ihc
    if (!manualRendererRef.current) {
      manualRendererRef.current = L.svg({ pane: paneId, padding: 1.2 })
      manualRendererRef.current.addTo(map)
    }
    const collection = {
      type: 'FeatureCollection',
      features: annotationRegions.map((region) => ({
        type: 'Feature',
        id: region.id,
        properties: { regionId: region.id },
        geometry: region.geometry,
      })),
    }
    const layer = L.geoJSON(
      toLeafletGeoJSON(collection, { imageHeight: heightFor('ihc') }),
      {
        pane: paneId,
        renderer: manualRendererRef.current,
        interactive: false,
        className: 'manual-region-path',
        style: () => ({
          color: MANUAL_REGION_COLOR,
          weight: 1.6,
          opacity: 0.95,
          dashArray: '5 4',
          fillColor: MANUAL_REGION_COLOR,
          fillOpacity: 0.14,
          lineCap: 'round',
          lineJoin: 'round',
        }),
      },
    )
    layer.addTo(map)
    manualLayerRef.current = layer

    return () => {
      if (manualLayerRef.current === layer) manualLayerRef.current = null
      if (map.hasLayer(layer)) map.removeLayer(layer)
    }
  }, [mapReady, referenceImage?.url, ihcImage?.height, heAnnotationHeight, annotationRegions])

  // Graded IHC nuclei.
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    if (gradeLayerRef.current && map.hasLayer(gradeLayerRef.current)) {
      map.removeLayer(gradeLayerRef.current)
      gradeLayerRef.current = null
    }
    if (
      !gradeDisplay ||
      !ihcLayer?.visible ||
      !ihcLayerData?.features ||
      !referenceImage?.url
    ) {
      return undefined
    }

    const paneId = LAYER_PANE_IDS.ihc
    if (!gradeRendererRef.current) {
      gradeRendererRef.current = L.svg({ pane: paneId, padding: 1.2 })
      gradeRendererRef.current.addTo(map)
    }

    const interactive = canGradeCells
    const features = ihcLayerData.features.map((feature, index) => ({
      ...feature,
      properties: { ...(feature.properties || {}) },
      __annotationKey: annotationKeys[index] || `feature-${index}`,
    }))
    const pathMap = new Map()
    gradePathsRef.current = pathMap

    const applyGrade = (key, clear) => {
      const current = annotationRef.current
      current?.onGrade?.([key], clear ? null : current?.activeGrade)
    }

    const layer = L.geoJSON(
      toLeafletGeoJSON(
        { type: 'FeatureCollection', features },
        { imageHeight: heightFor('ihc') },
      ),
      {
        pane: paneId,
        renderer: gradeRendererRef.current,
        interactive,
        className: interactive
          ? 'cell-grade-path cell-grade-path--interactive'
          : 'cell-grade-path',
        style: (feature) =>
          gradePathStyle(gradesRef.current[feature.__annotationKey] ?? autoGradesRef.current[feature.__annotationKey] ?? 'negative', fillOpacityRef.current),
        onEachFeature: (feature, pathLayer) => {
          pathMap.set(feature.__annotationKey, pathLayer)
          if (!interactive) return
          pathLayer.on('mousedown', (event) => {
            if (event.originalEvent) {
              L.DomEvent.preventDefault(event.originalEvent)
              L.DomEvent.stopPropagation(event.originalEvent)
            }
            if (document.activeElement instanceof HTMLElement) {
              document.activeElement.blur()
            }
            gradingRef.current = true
            map.dragging.disable()
            annotationRef.current?.onGradeStart?.()
            applyGrade(
              feature.__annotationKey,
              Boolean(event.originalEvent?.altKey),
            )
            const endGrading = () => {
              gradingRef.current = false
              map.dragging.enable()
              window.removeEventListener('mouseup', endGrading)
            }
            window.addEventListener('mouseup', endGrading)
          })
          pathLayer.on('mouseover', (event) => {
            if (!gradingRef.current) return
            applyGrade(
              feature.__annotationKey,
              Boolean(event.originalEvent?.altKey),
            )
          })
        },
      },
    )
    layer.addTo(map)
    gradeLayerRef.current = layer
    prevGradesRef.current = { ...gradesRef.current }
    prevAutoGradesRef.current = { ...autoGradesRef.current }

    return () => {
      gradingRef.current = false
      gradePathsRef.current = new Map()
      if (gradeLayerRef.current === layer) gradeLayerRef.current = null
      if (map.hasLayer(layer)) map.removeLayer(layer)
    }
  }, [
    mapReady,
    referenceImage?.url,
    heAnnotationHeight,
    ihcImage?.height,
    gradeDisplay,
    canGradeCells,
    annotationKeys,
    ihcLayer?.visible,
    ihcLayerData,
  ])

  // Recolor only changed nuclei so drag painting and threshold scrubbing stay
  // responsive.
  useEffect(() => {
    const layer = gradeLayerRef.current
    if (!layer) return
    const previous = prevGradesRef.current
    const next = gradesRef.current
    const prevAuto = prevAutoGradesRef.current
    const nextAuto = autoGradesRef.current
    const changed = new Set()
    const manualKeys = new Set([...Object.keys(previous), ...Object.keys(next)])
    manualKeys.forEach((key) => {
      if (previous[key] !== next[key]) changed.add(key)
    })
    const autoKeys = new Set([...Object.keys(prevAuto), ...Object.keys(nextAuto)])
    autoKeys.forEach((key) => {
      if (prevAuto[key] !== nextAuto[key]) changed.add(key)
    })
    if (!changed.size) return

    if (changed.size > 150) {
      layer.setStyle((feature) =>
        gradePathStyle(next[feature.__annotationKey] ?? nextAuto[feature.__annotationKey] ?? 'negative', fillOpacityRef.current),
      )
    } else {
      changed.forEach((key) => {
        gradePathsRef.current.get(key)?.setStyle(gradePathStyle(next[key] ?? nextAuto[key] ?? 'negative', fillOpacityRef.current))
      })
    }
    prevGradesRef.current = { ...next }
    prevAutoGradesRef.current = { ...nextAuto }
  }, [annotationGrades, annotationAutoGrades, gradeDisplay])

  // Respond to the fill-opacity control without recreating layers.
  useEffect(() => {
    if (!mapReady) return
    Object.entries(annotationLayerRefs.current).forEach(([key, layer]) => {
      if (!layer) return
      const palette = ANNOTATION_META[key] || ANNOTATION_META.ihc
      layer.setStyle((feature) =>
        annotationPathStyle(feature, palette, annotationFillOpacity),
      )
    })
    gradeLayerRef.current?.setStyle((feature) =>
      gradePathStyle(
        gradesRef.current[feature.__annotationKey] ?? autoGradesRef.current[feature.__annotationKey] ?? 'negative',
        annotationFillOpacity,
      ),
    )
  }, [annotationFillOpacity, mapReady, annotationGrades])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    if (!annotation?.active || !referenceImage?.url) return undefined
    if (!['lasso', 'brush', 'eraser'].includes(annotationTool)) return undefined

    const doubleClickZoom = map.options.doubleClickZoom
    map.doubleClickZoom.disable()
    const handle = attachAnnotationTools(map, {
      tool: annotationTool,
      brushRadius: annotation.brushRadius,
      annotationOffset: annotation.offset || EMPTY_OFFSET,
      imageHeight: heightFor('ihc'),
      onRegion: (geometry, meta) => annotation.onAddRegion?.(geometry, meta),
      onErase: (geometry) => annotation.onEraseRegion?.(geometry),
    })

    return () => {
      handle.destroy()
      if (doubleClickZoom) map.doubleClickZoom.enable()
    }
  }, [
    mapReady,
    referenceImage?.url,
    heAnnotationHeight,
    ihcImage?.height,
    annotation?.active,
    annotation?.brushRadius,
    annotation?.offset?.x,
    annotation?.offset?.y,
    annotation?.onAddRegion,
    annotation?.onEraseRegion,
    annotationTool,
  ])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined

    const applyOffsets = () => {
      const scale = map.options.crs.scale(map.getZoom())
      ;['he', 'ihc'].forEach((side) => {
        const pane = map.getPane(LAYER_PANE_IDS[side])
        if (!pane) return
        const offset = annotationOffsets[side] || EMPTY_OFFSET
        pane.style.transform = `translate3d(${offset.x * scale}px, ${
          offset.y * scale
        }px, 0)`
      })
    }

    applyOffsets()
    map.on('zoom', applyOffsets)
    map.on('zoomend', applyOffsets)

    return () => {
      map.off('zoom', applyOffsets)
      map.off('zoomend', applyOffsets)
    }
  }, [mapReady, annotationOffsets])

  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return undefined
    const pane = map.getPane(OVERLAY_IMAGE_PANES.ihc)
    if (!pane) return undefined

    const applyImageOffset = () => {
      const scale = map.options.crs.scale(map.getZoom())
      pane.style.transform = `translate3d(${imageOffset.x * scale}px, ${
        imageOffset.y * scale
      }px, 0)`
    }

    applyImageOffset()
    map.on('zoom', applyImageOffset)
    map.on('zoomend', applyImageOffset)

    return () => {
      map.off('zoom', applyImageOffset)
      map.off('zoomend', applyImageOffset)
    }
  }, [mapReady, imageOffset])

  const fitView = useCallback(() => {
    const map = mapRef.current
    const bounds = imageBounds(referenceImage)
    if (!map || !bounds) return
    map.fitBounds(bounds, { padding: [12, 12], animate: true, duration: 0.25 })
  }, [referenceImage])

  const zoomPercent = useMemo(() => Math.round(2 ** zoom * 100), [zoom])
  const loading = heLoading || ihcLoading || heState === 'loading' || ihcState === 'loading'
  const hasAnyImage = Boolean(heImage?.url || ihcImage?.url)
  const missingSides = [
    heImage?.url ? null : 'HE',
    ihcImage?.url ? null : 'IHC',
  ].filter(Boolean)

  const opacityRows = [
    { side: 'he', value: Math.round(heOpacity * 100), disabled: !heImage?.url },
    { side: 'ihc', value: Math.round(ihcOpacity * 100), disabled: !ihcImage?.url },
  ]

  return (
    <section
      aria-label="HE / IHC 叠加对比视图"
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-[#38475d] bg-[#2d2d2d] shadow-panel"
    >
      <header className="flex h-[58px] shrink-0 items-center justify-between gap-3 border-b border-[#3b4554] bg-[linear-gradient(180deg,#303134,#2b2c2f)] px-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#8f7bd4]/30 bg-[linear-gradient(135deg,rgba(255,111,145,0.22),rgba(101,230,178,0.22))] font-mono text-[9px] font-semibold tracking-[0.02em] text-[#e6dcff]">
            OVR
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="whitespace-nowrap text-[12.5px] font-semibold text-[#e8ebef]">
                HE + IHC 叠加对比
              </span>
              <span className="hidden h-2.5 w-px bg-[#484c54] sm:block" />
              <span className="hidden whitespace-nowrap font-mono text-[8.5px] uppercase tracking-[0.12em] text-[#7c8590] sm:block">
                Registration
              </span>
            </div>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 font-mono text-[9.5px] text-[#858e99]">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${IMAGE_META.he.dotClass}`} />
              <span className="max-w-[34%] truncate" title={heImageFile?.name || '未加载'}>
                {heImageFile?.name || 'HE 缺失'}
              </span>
              <span className="text-[#5d6673]">+</span>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${IMAGE_META.ihc.dotClass}`} />
              <span className="max-w-[34%] truncate" title={ihcImageFile?.name || '未加载'}>
                {ihcImageFile?.name || 'IHC 缺失'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={fitView}
            disabled={!hasAnyImage}
            title="适配视图（缩放至整张切片）"
            aria-label="适配视图"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#41464e] bg-[#2c2e33] text-[#8e98a5] transition-colors hover:border-[#53627a] hover:bg-[#343942] hover:text-[#c7d4e8] disabled:cursor-default disabled:opacity-40"
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
        </div>
      </header>

      <div
        className={`viewer-map relative min-h-0 flex-1 overflow-hidden ${
          !hasAnyImage || anyImageError ? 'no-image' : ''
        }`}
      >
        <div
          ref={mapNodeRef}
          role="application"
          aria-label="HE / IHC 叠加交互式切片查看器"
          className="absolute inset-0"
        />

        {loading && !anyImageError && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[640] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-md border border-[#3a4554] bg-[#1d2127]/92 px-3 py-2 text-[10px] text-[#adbbce] shadow-lg backdrop-blur-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7ea8f5]" />
            正在解码并合成切片
          </div>
        )}

        {!hasAnyImage && !heLoading && !ihcLoading && (
          <div className="absolute inset-0 z-[650] flex items-center justify-center bg-[#181a1d]/78 p-6 backdrop-blur-[1.5px]">
            <div className="max-w-[310px] text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#3e4858] bg-[#252b33] shadow-[0_12px_32px_rgba(0,0,0,0.25)]">
                <ImageOff className="h-6 w-6 text-[#7e93b4]" strokeWidth={1.45} />
              </div>
              <h3 className="mt-4 text-[13px] font-medium text-[#d9dee5]">
                当前切片组没有可叠加的图像
              </h3>
              <p className="mt-2 text-[10.5px] leading-5 text-[#7f8895]">
                叠加视图需要 HE 或 IHC 图像。请切换切片组或重新导入数据。
              </p>
            </div>
          </div>
        )}

        {hasAnyImage && !anyImageError && (
          <div className="absolute left-3 top-3 z-[680] w-[224px] rounded-lg border border-[#3d4654]/90 bg-[#1d2127]/92 p-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-[#8490a0]">
                <Layers3 className="h-3 w-3" strokeWidth={1.7} />
                叠加强度
              </span>
              <span className="font-mono text-[8px] text-[#5f6b7a]">
                {missingSides.length ? `缺少 ${missingSides.join(' / ')}` : 'HE × IHC'}
              </span>
            </div>
            {opacityRows.map(({ side, value, disabled }) => {
              const meta = IMAGE_META[side]
              return (
                <label key={side} className="mt-2 block">
                  <span className="flex items-center justify-between text-[9.5px]">
                    <span className="flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      <span className={disabled ? 'text-[#6d7681]' : 'text-[#c3ccd8]'}>
                        {meta.label}
                      </span>
                    </span>
                    <span className="font-mono text-[#8e9aab]">{value}%</span>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={value}
                    disabled={disabled}
                    onChange={(event) =>
                      onOpacityChange?.(side, Number(event.target.value) / 100)
                    }
                    aria-label={`${meta.label}不透明度`}
                    className="opacity-slider mt-1.5 disabled:cursor-not-allowed disabled:opacity-40"
                    style={{
                      '--thumb-color': meta.accent,
                      background: sliderBackground(value, meta.track),
                    }}
                  />
                </label>
              )
            })}
          </div>
        )}

        {hasAnyImage && !anyImageError && (
          <div
            className={`pointer-events-auto absolute right-3 top-3 z-[680] flex items-center gap-2 rounded-md border px-2.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.26)] backdrop-blur-md ${
              activeTarget === 'image'
                ? 'border-[#385b84]/80 bg-[#17212b]/92'
                : 'border-[#315b4d]/80 bg-[#17241f]/90'
            }`}
          >
            <Move3d
              className={`h-3.5 w-3.5 ${
                activeTarget === 'image' ? 'text-[#78b8f0]' : 'text-[#70d8b0]'
              }`}
              strokeWidth={1.7}
            />
            <span className="text-[9px] font-medium tracking-[0.03em] text-[#9bb1c4]">
              {activeTarget === 'image' ? 'IHC 图像偏移' : 'IHC 标测偏移'}
            </span>
            <span className="ml-0.5 flex items-center gap-1.5 font-mono text-[9.5px] text-[#d2e4e0]">
              <span>X {formatSigned(activeOffset.x)}</span>
              <span className="h-2.5 w-px bg-white/10" />
              <span>Y {formatSigned(activeOffset.y)}</span>
            </span>
            {(activeOffset.x !== 0 || activeOffset.y !== 0) && (
              <button
                type="button"
                onClick={onResetOffset}
                title="将当前偏移归零"
                aria-label="将当前偏移归零"
                className="ml-0.5 flex h-5 w-5 items-center justify-center rounded text-[#8ca6b9] transition-colors hover:bg-white/[0.07] hover:text-[#d4ebe1]"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
              </button>
            )}
          </div>
        )}

        {annotationError && hasAnyImage && !anyImageError && (
          <div className="absolute bottom-16 left-3 z-[680] flex max-w-[300px] items-start gap-2 rounded-md border border-[#6a5131]/80 bg-[#2b241a]/92 px-2.5 py-2 text-[9.5px] leading-4 text-[#d6b27c] shadow-md backdrop-blur-md">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">标测加载失败：{annotationError}</span>
          </div>
        )}

        {layerDetails.length > 0 && hasAnyImage && !anyImageError && (
          <div className="absolute bottom-3 left-3 z-[680] flex max-w-[calc(100%-96px)] flex-wrap items-center gap-1.5">
            {layerDetails.map((layer) => {
              const palette = ANNOTATION_META[layer.key] || ANNOTATION_META.ihc
              return (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => onToggleAnnotationLayer?.(layer.key)}
                  title={
                    layer.error ||
                    `${layer.visible ? '隐藏' : '显示'} ${palette.label} GeoJSON${
                      layer.file?.name ? `：${layer.file.name}` : ''
                    }`
                  }
                  className={`pointer-events-auto flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[8.5px] shadow-md backdrop-blur-md transition-opacity ${
                    layer.visible
                      ? palette.chip
                      : 'border-white/[0.08] bg-[#1a1d20]/78 text-[#65707c] opacity-80 hover:opacity-100'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      layer.visible ? palette.dotClass : 'bg-[#555d66]'
                    }`}
                  />
                  <span>{palette.label}</span>
                  {layer.loading ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  ) : layer.error ? (
                    <AlertTriangle className="h-2.5 w-2.5" />
                  ) : (
                    <span className="opacity-80">{layer.featureCount}</span>
                  )}
                  {!layer.visible && <EyeOff className="h-2.5 w-2.5" />}
                </button>
              )
            })}
          </div>
        )}

        {anyImageError && (
          <div className="pointer-events-none absolute inset-0 z-[650] flex items-center justify-center bg-[#181a1d]/78 p-6 backdrop-blur-[1.5px]">
            <div className="max-w-[320px] text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#3e4858] bg-[#252b33] shadow-[0_12px_32px_rgba(0,0,0,0.25)]">
                <AlertTriangle className="h-6 w-6 text-[#d8ad63]" strokeWidth={1.45} />
              </div>
              <h3 className="mt-4 text-[13px] font-medium text-[#d9dee5]">
                叠加图像加载失败
              </h3>
              <p className="mt-2 text-[10.5px] leading-5 text-[#7f8895]">
                {heError || ihcError || '请确认 TIFF 文件未损坏，然后重新导入。'}
              </p>
            </div>
          </div>
        )}
      </div>

      <footer className="flex h-[30px] shrink-0 items-center justify-between gap-2 border-t border-[#3b4554] bg-[#28292c] px-3 font-mono text-[8.5px] text-[#6f7781]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="whitespace-nowrap">
            {referenceImage
              ? `HE ${heImage ? '✓' : '—'} · IHC ${ihcImage ? '✓' : '—'}`
              : '— × — px'}
          </span>
          {layerDetails.length > 0 && (
            <span className="flex items-center gap-1 text-[#788896]">
              <Layers3 className="h-2.5 w-2.5" />
              {activeLayerCount} / {layerDetails.length} 标测
            </span>
          )}
          <span className="hidden whitespace-nowrap text-[#5f6874] md:inline">
            HE {Math.round(heOpacity * 100)}% · IHC {Math.round(ihcOpacity * 100)}%
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden whitespace-nowrap sm:inline">
            X {cursor ? formatCoordinate(cursor.x) : '—'} &nbsp; Y{' '}
            {cursor ? formatCoordinate(cursor.y) : '—'}
          </span>
          <span className="whitespace-nowrap text-[#8b95a2]">{zoomPercent}%</span>
        </div>
      </footer>
    </section>
  )
}

export default memo(OverlayViewer)
