import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { UploadCloud } from 'lucide-react'
import TopBar from './components/TopBar'
import Sidebar from './components/Sidebar'
import CaseStrip from './components/CaseStrip'
import StatsPanel from './components/StatsPanel'
import SliceViewer from './components/SliceViewer'
import OverlayViewer from './components/OverlayViewer'
import AnnotationBar from './components/AnnotationBar'
import MaskBar from './components/MaskBar'
import ToastViewport from './components/ToastViewport'
import ImportOverlay from './components/ImportOverlay'
import WorkspaceEmpty from './components/WorkspaceEmpty'
import YoloWsiViewer from './components/YoloWsiViewer'
import { createDemoDataset } from './data/demo'
import { FILE_ROLE, groupFiles } from './utils/grouping'
import {
  decodeMaskFile,
  decodeTiffFile,
  getDatasetFolderName,
  parseGeoJSONFile,
  prepareFiles,
} from './utils/files'
import {
  downloadGeoJSON,
  getRegisteredFileName,
} from './utils/geojson'
import {
  applyGradesToFeatureCollection,
  buildFeatureKeys,
  GRADE_ORDER,
  isPositiveClassification,
} from './utils/annotations'
import {
  applyDabToHeData,
  clampDabThreshold,
  computeIhcAutoGrades,
  DAB_THRESHOLD_DEFAULT,
  DAB_THRESHOLD_STEP,
  hasDabMetrics,
} from './utils/dabGrades'
import {
  getGroupAnnotations,
  manualAnnotationsReducer,
} from './utils/manualAnnotations'
import {
  getDatasetStorageKey,
  getLegacyDatasetStorageKey,
  getGroupStorageKey,
  getLegacyGroupStorageKey,
  loadGroupAnnotation,
  saveGroupAnnotation,
} from './utils/annotationStore'
import {
  applyMaskOperations,
  createBinaryMaskSurface,
  downloadBlob,
  downloadPngBlob,
  getMaskLabelMeta,
  makeClassMaskPng,
  makeBinaryMaskPng,
} from './utils/maskEditing'
import { buildMaskZip } from './utils/maskDatasetExport'
import { useEditedMask } from './hooks/useEditedMask'
import {
  collectDroppedEntries,
  splitEntriesByRole,
} from './utils/importSources'
import { prepareYoloWsiImport } from './utils/yoloWsi'

const EMPTY_OFFSET = Object.freeze({ x: 0, y: 0 })
const NOOP = () => {}
const HelpDialog = lazy(() => import('./components/HelpDialog'))
const ImportSourcesDialog = lazy(() => import('./components/ImportSourcesDialog'))

const DROP_ROLE_CONFIG = {
  heImages: { role: FILE_ROLE.HE, prefix: 'he', annotationSide: null },
  heGeojson: {
    role: FILE_ROLE.GEOJSON,
    prefix: 'he_geo',
    annotationSide: FILE_ROLE.HE,
  },
  ihcImages: { role: FILE_ROLE.IHC, prefix: 'ihc', annotationSide: null },
  ihcGeojson: {
    role: FILE_ROLE.GEOJSON,
    prefix: 'ihc_geo',
    annotationSide: FILE_ROLE.IHC,
  },
  maskImages: { role: FILE_ROLE.MASK, prefix: 'mask', annotationSide: null },
}

function createDefaultLayerVisibility() {
  return {
    // Each view starts focused on its own annotation: HE shows the HE
    // outlines, IHC shows the IHC nuclei; the other layer can be toggled on.
    he: { he: true, ihc: false },
    ihc: { he: false, ihc: true },
  }
}

function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tagName = target.tagName
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT'
}

function formatSigned(value) {
  return `${value >= 0 ? '+' : ''}${value}`
}

function resolveImageFile(file, cache) {
  if (!file) return null
  if (file.error || file.image?.url) return file
  const entry = cache[file.id]
  if (entry?.status === 'ready') {
    return { ...file, image: entry.image, error: null, loading: false }
  }
  if (entry?.status === 'error') {
    return { ...file, image: null, error: entry.error, loading: false }
  }
  return { ...file, loading: true }
}

function resolveGeojsonFile(file, cache) {
  if (!file) return null
  if (file.error || file.geojson) return file
  const entry = cache[file.id]
  if (entry?.status === 'ready') {
    return { ...file, geojson: entry.data, error: null, loading: false }
  }
  if (entry?.status === 'error') {
    return { ...file, geojson: null, error: entry.error, loading: false }
  }
  return { ...file, loading: true }
}

export default function App() {
  const initialDatasetRef = useRef()
  if (!initialDatasetRef.current) {
    initialDatasetRef.current = createDemoDataset()
  }

  const [dataset, setDataset] = useState(initialDatasetRef.current)
  const [wsiCase, setWsiCase] = useState(null)
  const [selectedGroupId, setSelectedGroupId] = useState(
    () => initialDatasetRef.current.groups[0]?.id || null,
  )
  const [annotationOffsets, setAnnotationOffsets] = useState({})
  const [imageOffsets, setImageOffsets] = useState({})
  const [alignTarget, setAlignTarget] = useState('image')
  const [layerVisibility, setLayerVisibility] = useState(
    createDefaultLayerVisibility,
  )
  const [syncEnabled, setSyncEnabled] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [fitNonce, setFitNonce] = useState(0)
  const [isImporting, setIsImporting] = useState(false)
  const [importProgress, setImportProgress] = useState(null)
  const [sourcesDialogOpen, setSourcesDialogOpen] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [toasts, setToasts] = useState([])
  const [viewLayout, setViewLayout] = useState('split')
  const [topBarState, setTopBarState] = useState('compact')
  const [sidebarState, setSidebarState] = useState('compact')
  const [registrationOpen, setRegistrationOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const handleCycleTopBar = useCallback(() => {
    setTopBarState((value) => (value === 'full' ? 'compact' : 'full'))
  }, [])
  const handleCycleSidebar = useCallback(() => {
    setSidebarState((value) => (value === 'full' ? 'compact' : 'full'))
  }, [])
  const [overlayOpacity, setOverlayOpacity] = useState({ he: 1, ihc: 0.5 })
  const [annotationFillOpacity, setAnnotationFillOpacity] = useState(0)
  // Tumor mask is a separate raster overlay, off by default.
  const [maskVisible, setMaskVisible] = useState(false)
  const [maskOpacity, setMaskOpacity] = useState(0.45)
  const [anchorMode, setAnchorMode] = useState(false)
  const [anchorPair, setAnchorPair] = useState(null)
  const [annotationMode, setAnnotationMode] = useState(false)
  const [maskMode, setMaskMode] = useState(false)
  const [maskBatchExport, setMaskBatchExport] = useState(null)
  const [dabThreshold, setDabThreshold] = useState(DAB_THRESHOLD_DEFAULT)
  const [annotationTool, setAnnotationTool] = useState('pointer')
  const [maskTool, setMaskTool] = useState('pointer')
  const [brushRadius, setBrushRadius] = useState(24)
  const [activeGrade, setActiveGrade] = useState('negative')
  const [showGrades, setShowGrades] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)
  const [manualState, dispatchManual] = useReducer(manualAnnotationsReducer, {
    byGroup: {},
    history: {},
  })
  const [imageCache, setImageCache] = useState({})
  const [geojsonCache, setGeojsonCache] = useState({})
  const persistenceSnapshotRef = useRef(null)
  persistenceSnapshotRef.current = { dataset, manualState }

  const fileInputRef = useRef(null)
  const objectUrlsRef = useRef(new Set())
  const toastTimersRef = useRef(new Map())
  const toastCounterRef = useRef(0)
  const imageCacheRef = useRef({})
  const geojsonCacheRef = useRef({})
  const datasetEpochRef = useRef(0)

  const mapRegistryRef = useRef({ he: null, ihc: null })
  const syncEnabledRef = useRef(syncEnabled)
  const syncApplyingRef = useRef(false)
  const lastActiveSideRef = useRef('he')

  const selectedGroup = useMemo(
    () => dataset.groups.find((group) => group.id === selectedGroupId) || null,
    [dataset.groups, selectedGroupId],
  )

  const annotationOffset = useMemo(
    () => annotationOffsets[selectedGroupId] || EMPTY_OFFSET,
    [annotationOffsets, selectedGroupId],
  )

  const imageOffset = useMemo(
    () => imageOffsets[selectedGroupId] || EMPTY_OFFSET,
    [imageOffsets, selectedGroupId],
  )

  const resolvedHeFile = useMemo(
    () => resolveImageFile(selectedGroup?.he, imageCache),
    [selectedGroup, imageCache],
  )
  const resolvedIhcFile = useMemo(
    () => resolveImageFile(selectedGroup?.ihc, imageCache),
    [selectedGroup, imageCache],
  )
  const resolvedMaskFile = useMemo(
    () => resolveImageFile(selectedGroup?.mask, imageCache),
    [selectedGroup, imageCache],
  )
  const ihcAnnotationDescriptor = useMemo(() => {
    if (!selectedGroup) return null
    if (selectedGroup.ihcGeojson) return selectedGroup.ihcGeojson
    // An unlabelled single annotation retains the original behaviour of
    // being displayed on the IHC panel.
    if (selectedGroup.geojson?.annotationSide !== 'he') {
      return selectedGroup.geojson
    }
    return null
  }, [selectedGroup])

  const resolvedIhcAnnotationFile = useMemo(
    () => resolveGeojsonFile(ihcAnnotationDescriptor, geojsonCache),
    [ihcAnnotationDescriptor, geojsonCache],
  )
  const resolvedHeAnnotationFile = useMemo(
    () => resolveGeojsonFile(selectedGroup?.heGeojson, geojsonCache),
    [selectedGroup, geojsonCache],
  )

  const currentGeojsonData = resolvedIhcAnnotationFile?.geojson || null
  const annotationLoading = Boolean(resolvedIhcAnnotationFile?.loading)
  const annotationError = resolvedIhcAnnotationFile?.error || null
  const effectiveAlignTarget =
    alignTarget === 'annotation' && ihcAnnotationDescriptor
      ? 'annotation'
      : 'image'
  const activeOffset =
    effectiveAlignTarget === 'annotation' ? annotationOffset : imageOffset
  const canExport = Boolean(currentGeojsonData)
  const registeredFileName = useMemo(
    () =>
      ihcAnnotationDescriptor?.name
        ? getRegisteredFileName(ihcAnnotationDescriptor.name)
        : '',
    [ihcAnnotationDescriptor],
  )

  const selectedAnnotations = getGroupAnnotations(manualState, selectedGroupId)
  const manualGrades = selectedAnnotations.grades
  const gradedCount = Object.keys(manualGrades).length

  const maskOps = selectedAnnotations.maskOps || []
  const maskLabel = selectedAnnotations.maskLabel || 'other'
  const maskGroups = useMemo(
    () => dataset.groups.filter((group) => group.mask?.file),
    [dataset.groups],
  )
  const editedMask = useEditedMask(
    resolvedMaskFile?.image,
    maskOps,
    maskLabel,
  )
  const viewMaskFile = useMemo(() => {
    if (
      !resolvedMaskFile ||
      !editedMask.preview ||
      editedMask.sourceUrl !== resolvedMaskFile.image?.url
    ) {
      return resolvedMaskFile
    }
    return {
      ...resolvedMaskFile,
      image: {
        ...resolvedMaskFile.image,
        url: editedMask.preview.url,
        width: editedMask.preview.width,
        height: editedMask.preview.height,
      },
    }
  }, [resolvedMaskFile, editedMask.preview])
  const maskEditAvailable = Boolean(
    selectedGroup?.mask &&
      resolvedMaskFile?.image?.url &&
      editedMask.surface &&
      editedMask.sourceUrl === resolvedMaskFile.image.url &&
      !editedMask.loading,
  )
  const canExportMask = maskEditAvailable

  const ihcFeatures = currentGeojsonData?.features || null
  const ihcFeatureKeys = useMemo(
    () => (ihcFeatures ? buildFeatureKeys(ihcFeatures) : []),
    [ihcFeatures],
  )
  // viewer_geo/ GeoJSONs carry per-cell DAB metrics; the slider only repeats
  // the final comparison, so grading stays instant.
  const dabAvailable = useMemo(
    () => Boolean(ihcFeatures && hasDabMetrics(ihcFeatures)),
    [ihcFeatures],
  )
  // DAB auto-grades are the default strong/negative classification; manual
  // grades stored in the annotation state still take precedence. Datasets
  // produced before viewer_geo/ existed fall back to the imported Positive
  // classification so old judged GeoJSON still displays its positives.
  const autoGrades = useMemo(() => {
    if (!ihcFeatures) return {}
    if (dabAvailable) {
      return computeIhcAutoGrades(ihcFeatures, ihcFeatureKeys, dabThreshold)
    }
    const map = {}
    ihcFeatures.forEach((feature, index) => {
      if (isPositiveClassification(feature)) map[ihcFeatureKeys[index]] = 'strong'
    })
    return map
  }, [dabAvailable, ihcFeatures, ihcFeatureKeys, dabThreshold])
  const positiveIhcKeySet = useMemo(() => {
    const set = new Set()
    if (!ihcFeatures) return set
    ihcFeatures.forEach((feature, index) => {
      const key = ihcFeatureKeys[index]
      if (autoGrades[key] !== 'strong') return
      set.add(key)
      const name = feature?.properties?.name
      if (name) set.add(String(name))
    })
    return set
  }, [autoGrades, ihcFeatures, ihcFeatureKeys])

  const dabHeData = useMemo(
    () => applyDabToHeData(resolvedHeAnnotationFile?.geojson, positiveIhcKeySet),
    [resolvedHeAnnotationFile?.geojson, positiveIhcKeySet],
  )
  // HE colors follow the matched IHC threshold. The IHC annotation layer stays
  // untouched and the dedicated grade layer recolors nuclei in place, so
  // dragging the slider never rebuilds the 2000+ polygon IHC layer.
  const dabHeFile = useMemo(() => {
    const rawHe = resolvedHeAnnotationFile?.geojson
    if (!resolvedHeAnnotationFile || !dabHeData || dabHeData === rawHe) {
      return resolvedHeAnnotationFile
    }
    return {
      ...resolvedHeAnnotationFile,
      id: `${resolvedHeAnnotationFile.id || 'he'}@dab:${dabThreshold}`,
      geojson: dabHeData,
    }
  }, [dabHeData, dabThreshold, resolvedHeAnnotationFile])

  const gradeStats = useMemo(() => {
    if (!ihcFeatures?.length) return null
    const counts = { negative: 0, weak: 0, moderate: 0, strong: 0 }
    let manual = 0
    ihcFeatures.forEach((_, index) => {
      const key = ihcFeatureKeys[index]
      const manualGrade = manualGrades[key]
      if (Object.prototype.hasOwnProperty.call(manualGrades, key)) manual += 1
      const gradeKey = manualGrade ?? (autoGrades[key] ? 'strong' : 'negative')
      if (counts[gradeKey] === undefined) return
      counts[gradeKey] += 1
    })
    return { total: ihcFeatures.length, counts, manual }
  }, [ihcFeatures, ihcFeatureKeys, manualGrades, autoGrades])
  const groupHistory = selectedGroupId
    ? manualState.history[selectedGroupId]
    : null
  const canUndo = Boolean(groupHistory?.past?.length)
  const canRedo = Boolean(groupHistory?.future?.length)
  const canGrade = Boolean(currentGeojsonData && ihcFeatureKeys.length)
  const datasetStorageKey = useMemo(
    () => getDatasetStorageKey(dataset),
    [dataset],
  )
  const groupStorageKey = useMemo(
    () => getGroupStorageKey(selectedGroup),
    [selectedGroup],
  )
  const legacyDatasetStorageKey = useMemo(
    () => getLegacyDatasetStorageKey(dataset),
    [dataset],
  )
  const legacyGroupStorageKey = useMemo(
    () => getLegacyGroupStorageKey(selectedGroup),
    [selectedGroup],
  )

  const heViewAnnotations = useMemo(
    () => [
      {
        key: 'he',
        file: dabHeFile,
        visible: layerVisibility.he.he,
      },
      {
        key: 'ihc',
        file: resolvedIhcAnnotationFile,
        visible: layerVisibility.he.ihc,
      },
    ],
    [
      dabHeFile,
      resolvedIhcAnnotationFile,
      layerVisibility.he.he,
      layerVisibility.he.ihc,
    ],
  )

  const ihcViewAnnotations = useMemo(
    () => [
      {
        key: 'he',
        file: dabHeFile,
        visible: layerVisibility.ihc.he,
      },
      {
        key: 'ihc',
        file: resolvedIhcAnnotationFile,
        visible: layerVisibility.ihc.ihc,
      },
    ],
    [
      dabHeFile,
      resolvedIhcAnnotationFile,
      layerVisibility.ihc.he,
      layerVisibility.ihc.ihc,
    ],
  )

  const annotationLayerOffsets = useMemo(
    () => ({
      he: EMPTY_OFFSET,
      ihc: annotationOffset,
    }),
    [annotationOffset],
  )

  const handleToggleHeViewLayer = useCallback((layerKey) => {
    setLayerVisibility((current) => ({
      ...current,
      he: { ...current.he, [layerKey]: !current.he[layerKey] },
    }))
  }, [])

  const handleToggleIhcViewLayer = useCallback((layerKey) => {
    setLayerVisibility((current) => ({
      ...current,
      ihc: { ...current.ihc, [layerKey]: !current.ihc[layerKey] },
    }))
  }, [])

  const applyViewToSibling = useCallback((sourceSide, center, zoom) => {
    if (syncApplyingRef.current) return

    const targetSide = sourceSide === 'he' ? 'ihc' : 'he'
    const targetMap = mapRegistryRef.current[targetSide]
    if (!targetMap) return

    if (targetMap._animatingZoom) return

    const targetCenter = targetMap.getCenter()
    const sameCenter =
      Math.abs(targetCenter.lat - center.lat) < 0.05 &&
      Math.abs(targetCenter.lng - center.lng) < 0.05
    const sameZoom = Math.abs(targetMap.getZoom() - zoom) < 0.002
    if (sameCenter && sameZoom) return

    // setView(..., { animate:false }) dispatches its move/zoom events
    // synchronously. Guarding this call means the sibling's echo is ignored
    // without delaying real user input by a timeout.
    syncApplyingRef.current = true
    try {
      targetMap.setView([center.lat, center.lng], zoom, { animate: false })
    } finally {
      syncApplyingRef.current = false
    }
  }, [])

  useEffect(() => {
    syncEnabledRef.current = syncEnabled
    if (!syncEnabled) return

    const sourceSide = lastActiveSideRef.current
    const sourceMap =
      mapRegistryRef.current[sourceSide] ||
      mapRegistryRef.current.he ||
      mapRegistryRef.current.ihc
    if (!sourceMap) return
    const actualSourceSide =
      mapRegistryRef.current.he === sourceMap ? 'he' : 'ihc'
    applyViewToSibling(
      actualSourceSide,
      sourceMap.getCenter(),
      sourceMap.getZoom(),
    )
  }, [syncEnabled, applyViewToSibling])

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id)
    if (timer) window.clearTimeout(timer)
    toastTimersRef.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const pushToast = useCallback(
    (title, type = 'info', message = '') => {
      const id = ++toastCounterRef.current
      setToasts((current) => [...current.slice(-3), { id, title, type, message }])
      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.id !== id))
        toastTimersRef.current.delete(id)
      }, 5200)
      toastTimersRef.current.set(id, timer)
    },
    [],
  )

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timer) => window.clearTimeout(timer))
      toastTimersRef.current.clear()
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      objectUrlsRef.current.clear()
    }
  }, [])

  const ensureImageLoaded = useCallback((file) => {
    if (!file?.file || file.image?.url) return
    if (imageCacheRef.current[file.id]) return

    const epoch = datasetEpochRef.current
    const loadingEntry = { status: 'loading' }
    imageCacheRef.current = {
      ...imageCacheRef.current,
      [file.id]: loadingEntry,
    }
    setImageCache(imageCacheRef.current)

    const decode = file.role === FILE_ROLE.MASK ? decodeMaskFile : decodeTiffFile
    decode(file.file)
      .then((image) => {
        if (epoch !== datasetEpochRef.current) {
          URL.revokeObjectURL(image.url)
          return
        }
        objectUrlsRef.current.add(image.url)
        imageCacheRef.current = {
          ...imageCacheRef.current,
          [file.id]: { status: 'ready', image },
        }
        setImageCache(imageCacheRef.current)
      })
      .catch((error) => {
        if (epoch !== datasetEpochRef.current) return
        imageCacheRef.current = {
          ...imageCacheRef.current,
          [file.id]: {
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          },
        }
        setImageCache(imageCacheRef.current)
      })
  }, [])

  const ensureGeojsonLoaded = useCallback((file) => {
    if (!file?.file || file.geojson) return
    if (geojsonCacheRef.current[file.id]) return

    const epoch = datasetEpochRef.current
    geojsonCacheRef.current = {
      ...geojsonCacheRef.current,
      [file.id]: { status: 'loading' },
    }
    setGeojsonCache(geojsonCacheRef.current)

    parseGeoJSONFile(file.file)
      .then((data) => {
        if (epoch !== datasetEpochRef.current) return
        geojsonCacheRef.current = {
          ...geojsonCacheRef.current,
          [file.id]: { status: 'ready', data },
        }
        setGeojsonCache(geojsonCacheRef.current)
      })
      .catch((error) => {
        if (epoch !== datasetEpochRef.current) return
        geojsonCacheRef.current = {
          ...geojsonCacheRef.current,
          [file.id]: {
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          },
        }
        setGeojsonCache(geojsonCacheRef.current)
      })
  }, [])

  useEffect(() => {
    if (!selectedGroup) return
    ensureImageLoaded(selectedGroup.he)
    ensureImageLoaded(selectedGroup.ihc)
    ensureImageLoaded(selectedGroup.mask)
    ensureGeojsonLoaded(selectedGroup.heGeojson)
    ensureGeojsonLoaded(ihcAnnotationDescriptor)
  }, [
    selectedGroup,
    ihcAnnotationDescriptor,
    ensureImageLoaded,
    ensureGeojsonLoaded,
  ])

  const handleRegisterMap = useCallback((side, map) => {
    mapRegistryRef.current[side] = map
  }, [])

  const handleMapViewChange = useCallback(
    (sourceSide, center, zoom) => {
      lastActiveSideRef.current = sourceSide
      if (!syncEnabledRef.current) return
      applyViewToSibling(sourceSide, center, zoom)
    },
    [applyViewToSibling],
  )

  const handleMapZoomAnim = useCallback((sourceSide, center, zoom) => {
    if (!syncEnabledRef.current) return
    const targetSide = sourceSide === 'he' ? 'ihc' : 'he'
    const targetMap = mapRegistryRef.current[targetSide]
    if (!targetMap) return
    // A zoomanim from the pane we are already steering indicates the echo of
    // our own programmatic animation, not a new user gesture.
    if (targetMap._animatingZoom) return

    const targetCenter = targetMap.getCenter()
    const sameCenter =
      Math.abs(targetCenter.lat - center.lat) < 0.05 &&
      Math.abs(targetCenter.lng - center.lng) < 0.05
    if (sameCenter && Math.abs(targetMap.getZoom() - zoom) < 0.001) return

    targetMap.setView([center.lat, center.lng], zoom, {
      animate: true,
      duration: 0.25,
    })
  }, [])

  const handleSelectGroup = useCallback(
    (id) => {
      if (id === selectedGroupId) return
      const nextGroup = dataset.groups.find((group) => group.id === id)
      if (!nextGroup) return
      const keepMaskMode = maskMode && Boolean(nextGroup.mask)
      setAnchorMode(false)
      setAnchorPair(null)
      setRegistrationOpen(false)
      setAnnotationMode(false)
      setStatsOpen(false)
      setMaskMode(keepMaskMode)
      setMaskVisible(keepMaskMode)
      setSelectedGroupId(id)
      setSidebarOpen(false)
      setFitNonce((value) => value + 1)
    },
    [dataset.groups, maskMode, selectedGroupId],
  )

  const handleSelectAlignTarget = useCallback((target) => {
    if (target !== 'image' && target !== 'annotation') return
    setAlignTarget(target)
  }, [])

  const handleChangeViewLayout = useCallback((next) => {
    if (!['split', 'overlay', 'ihc-focus', 'he-focus'].includes(next)) return
    setViewLayout(next)
    // Anchors only make sense between two separate maps.
    setAnchorMode(false)
    setAnchorPair(null)
    setFitNonce((value) => value + 1)
  }, [])

  const handleChangeOverlayOpacity = useCallback((side, value) => {
    if (side !== 'he' && side !== 'ihc') return
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return
    setOverlayOpacity((current) => ({
      ...current,
      [side]: Math.min(1, Math.max(0, numeric)),
    }))
  }, [])

  const handleChangeAnnotationFillOpacity = useCallback((value) => {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return
    setAnnotationFillOpacity(Math.min(1, Math.max(0, numeric)))
  }, [])

  const handleToggleMask = useCallback(() => {
    setMaskVisible((value) => !value)
  }, [])

  const handleChangeMaskOpacity = useCallback((value) => {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return
    setMaskOpacity(Math.min(1, Math.max(0, numeric)))
  }, [])

  const handleToggleAnchorMode = useCallback(() => {
    setAnnotationMode(false)
    setMaskMode(false)
    setStatsOpen(false)
    setAnnotationTool('pointer')
    setAnchorMode((current) => !current)
    setAnchorPair(null)
  }, [])

  const handleAnchorPlace = useCallback((side, point) => {
    if (!point) return
    setAnchorPair((current) => {
      if (!current || current.sourceSide === side) {
        return { sourceSide: side, he: point, ihc: point }
      }
      return { ...current, [side]: point }
    })
  }, [])

  const handleAnchorDrag = useCallback((side, point) => {
    if (!point) return
    setAnchorPair((current) => {
      if (!current || current.sourceSide === side) return current
      return { ...current, [side]: point }
    })
  }, [])

  const cancelAnchor = useCallback(() => {
    setAnchorMode(false)
    setAnchorPair(null)
  }, [])

  const handleToggleRegistration = useCallback(() => {
    setRegistrationOpen((current) => {
      if (current) {
        setAnchorMode(false)
        setAnchorPair(null)
      } else {
        // Only one panel can be expanded at a time.
        setAnnotationMode(false)
        setMaskMode(false)
        setStatsOpen(false)
      }
      return !current
    })
  }, [])

  const finishAnchor = useCallback(() => {
    if (!anchorPair || !selectedGroupId) {
      cancelAnchor()
      return
    }
    const dx = Number((anchorPair.he.x - anchorPair.ihc.x).toFixed(2))
    const dy = Number((anchorPair.he.y - anchorPair.ihc.y).toFixed(2))
    setAnnotationOffsets((current) => ({
      ...current,
      [selectedGroupId]: { x: dx, y: dy },
    }))
    setAlignTarget('annotation')
    setAnchorMode(false)
    setAnchorPair(null)
    pushToast(
      '锚点配准完成',
      'success',
      `IHC 标测已按锚点平移 X ${formatSigned(dx)} / Y ${formatSigned(dy)} px`,
    )
  }, [anchorPair, cancelAnchor, pushToast, selectedGroupId])

  const handleResetOffset = useCallback(() => {
    if (!selectedGroupId) return
    const setter =
      effectiveAlignTarget === 'image' ? setImageOffsets : setAnnotationOffsets
    setter((current) => ({
      ...current,
      [selectedGroupId]: { x: 0, y: 0 },
    }))
  }, [effectiveAlignTarget, selectedGroupId])

  const handleToggleAnnotationMode = useCallback(() => {
    const next = !annotationMode
    setAnnotationMode(next)
    if (next) {
      // Only one panel can be expanded at a time.
      setRegistrationOpen(false)
      setMaskMode(false)
      setAnnotationTool('pointer')
      setAnchorMode(false)
      setAnchorPair(null)
      // Entering annotation mode reveals the grade colors (DAB-negative nuclei
      // turn blue) and the cell statistics panel immediately. Mask display is
      // left untouched: it stays off until the user opens the Mask panel.
      setShowGrades(true)
      setStatsOpen(true)
    } else {
      setStatsOpen(false)
    }
  }, [annotationMode])

  const handleToggleMaskMode = useCallback(() => {
    const next = !maskMode
    setMaskMode(next)
    if (!next) return
    // Only one panel can be expanded at a time.
    setRegistrationOpen(false)
    setAnnotationMode(false)
    setStatsOpen(false)
    setAnchorMode(false)
    setAnchorPair(null)
    setMaskVisible(true)
    setMaskTool('pointer')
    // The overlay pane is a blended single map; mask strokes need a real side.
    if (viewLayout === 'overlay') {
      setViewLayout('split')
      setFitNonce((value) => value + 1)
    }
  }, [maskMode, viewLayout])

  const handleDabThresholdChange = useCallback((value) => {
    setDabThreshold(clampDabThreshold(value))
  }, [])

  const handleSelectAnnotationTool = useCallback((tool) => {
    setAnnotationTool(tool)
    if (tool === 'cell') setShowGrades(true)
  }, [])

  const handleSelectGrade = useCallback((gradeKey) => {
    setActiveGrade(gradeKey)
    setShowGrades(true)
    // Choosing a grade means the user is about to grade nuclei.
    setAnnotationTool('cell')
  }, [])

  const handleSelectMaskTool = useCallback((tool) => {
    if (!['pointer', 'lasso', 'brush', 'eraser'].includes(tool)) return
    setMaskTool(tool)
  }, [])

  const handleSelectMaskLabel = useCallback(
    (label) => {
      if (!selectedGroupId || !['other', 'dcis', 'invasive'].includes(label)) return
      dispatchManual({
        type: 'mask-label',
        groupId: selectedGroupId,
        label,
      })
    },
    [selectedGroupId],
  )

  const handleGradeStart = useCallback(() => {
    if (!selectedGroupId) return
    dispatchManual({ type: 'grade-start', groupId: selectedGroupId })
  }, [selectedGroupId])

  const handleGradeCells = useCallback(
    (keys, grade) => {
      if (!selectedGroupId) return
      dispatchManual({
        type: 'grade',
        groupId: selectedGroupId,
        keys,
        grade,
      })
    },
    [selectedGroupId],
  )

  const handleUndoAnnotations = useCallback(() => {
    if (!selectedGroupId) return
    dispatchManual({ type: 'undo', groupId: selectedGroupId })
  }, [selectedGroupId])

  const handleRedoAnnotations = useCallback(() => {
    if (!selectedGroupId) return
    dispatchManual({ type: 'redo', groupId: selectedGroupId })
  }, [selectedGroupId])

  const handleClearGrades = useCallback(() => {
    if (!selectedGroupId) return
    dispatchManual({ type: 'clear-grades', groupId: selectedGroupId })
  }, [selectedGroupId])

  const handleClearMask = useCallback(() => {
    if (!selectedGroupId) return
    dispatchManual({ type: 'clear-mask', groupId: selectedGroupId })
  }, [selectedGroupId])

  const handleMaskEdit = useCallback(
    (op) => {
      if (!selectedGroupId || !op) return
      const width = Number(op.imageWidth) || 0
      const height = Number(op.imageHeight) || 0
      if (!width || !height || !op.points?.length) return
      dispatchManual({
        type: 'mask-edit',
        groupId: selectedGroupId,
        op: {
          kind: op.kind,
          erase: Boolean(op.erase),
          radius: op.radius ? op.radius / width : 0,
          points: op.points.map(([x, y]) => [
            Number((Number(x) / width).toFixed(6)),
            Number((Number(y) / height).toFixed(6)),
          ]),
        },
      })
    },
    [selectedGroupId],
  )

  const handleExportMask = useCallback(async () => {
    if (!editedMask.surface || !selectedGroup?.mask) {
      pushToast('当前切片组没有可导出的 Mask', 'warning')
      return
    }
    try {
      const blob = await makeBinaryMaskPng(editedMask.surface)
      const baseName = selectedGroup.mask.name.replace(/\.[^.]+$/, '') || 'mask'
      const name = `${baseName}_edited.png`
      downloadPngBlob(blob, name)
      pushToast(
        'Mask PNG 已导出',
        'success',
        `${name} · 灰度二值（肿瘤 255 / 背景 0），已包含全部涂改`,
      )
    } catch (error) {
      pushToast(
        'Mask 导出失败',
        'error',
        error instanceof Error ? error.message : String(error),
      )
    }
  }, [editedMask.surface, selectedGroup?.mask, pushToast])

  const handleExportTrainingMask = useCallback(async () => {
    if (!editedMask.surface || !selectedGroup?.mask) {
      pushToast('当前切片组没有可导出的 Mask', 'warning')
      return
    }
    try {
      const blob = await makeClassMaskPng(editedMask.surface, maskLabel)
      const baseName = selectedGroup.mask.name.replace(/\.[^.]+$/, '') || 'mask'
      const name = `${baseName}_class.png`
      downloadPngBlob(blob, name)
      const { classId, label: className } = getMaskLabelMeta(maskLabel)
      pushToast(
        '训练类别 Mask 已导出',
        'success',
        `${name} · 背景 0，当前类别 ${classId}（${className}）`,
      )
    } catch (error) {
      pushToast(
        '类别 Mask 导出失败',
        'error',
        error instanceof Error ? error.message : String(error),
      )
    }
  }, [editedMask.surface, maskLabel, pushToast, selectedGroup?.mask])

  const handleExportAllMasks = useCallback(async () => {
    if (!maskGroups.length) {
      pushToast('当前数据集没有可导出的 Mask', 'warning')
      return
    }

    setMaskBatchExport({ completed: 0, total: maskGroups.length, label: '' })
    const zipEntries = []
    const exportedMasks = []
    const skippedMasks = []
    const safeName = (value) =>
      String(value || '')
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
        .replace(/[. ]+$/g, '')
        .trim()
        .slice(0, 80) || 'mask'

    try {
      for (let index = 0; index < maskGroups.length; index += 1) {
        const group = maskGroups[index]
        const sourceName = group.mask?.name || `mask-${index + 1}`
        let decodedImage = null
        let surface = null
        try {
          let annotations = manualState.byGroup[group.id]
          if (!annotations) {
            const datasetKeys = [
              datasetStorageKey,
              legacyDatasetStorageKey,
            ]
              .filter(Boolean)
              .filter((key, keyIndex, keys) => keys.indexOf(key) === keyIndex)
            const groupKeys = [
              getGroupStorageKey(group),
              getLegacyGroupStorageKey(group),
            ]
              .filter(Boolean)
              .filter((key, keyIndex, keys) => keys.indexOf(key) === keyIndex)
            for (const datasetKey of datasetKeys) {
              for (const groupKey of groupKeys) {
                annotations = await loadGroupAnnotation(datasetKey, groupKey)
                if (annotations) break
              }
              if (annotations) break
            }
          }

          decodedImage = await decodeMaskFile(group.mask.file)
          surface = await createBinaryMaskSurface(decodedImage.url)
          applyMaskOperations(surface, annotations?.maskOps || [])
          const label = annotations?.maskLabel || 'other'
          const metadata = getMaskLabelMeta(label)
          const caseName = safeName(group.label || group.fullLabel)
          const maskName = safeName(sourceName.replace(/\.[^.]+$/, ''))
          const fileName = `masks/${String(index + 1).padStart(4, '0')}_${caseName}__${maskName}_class.png`
          const blob = await makeClassMaskPng(surface, label)
          zipEntries.push({ name: fileName, blob })
          exportedMasks.push({
            group: group.fullLabel || group.label,
            source: group.mask.path || sourceName,
            file: fileName,
            class_id: metadata.classId,
            class_name: metadata.label,
            width: surface.width,
            height: surface.height,
          })
        } catch (error) {
          skippedMasks.push({
            group: group.fullLabel || group.label,
            source: group.mask?.path || sourceName,
            error: error instanceof Error ? error.message : String(error),
          })
        } finally {
          if (decodedImage?.url) URL.revokeObjectURL(decodedImage.url)
          if (surface?.canvas) {
            surface.canvas.width = 0
            surface.canvas.height = 0
          }
        }
        setMaskBatchExport({
          completed: index + 1,
          total: maskGroups.length,
          label: group.label || sourceName,
        })
      }

      if (!exportedMasks.length) {
        throw new Error('所有 Mask 均无法读取，未生成导出文件')
      }

      const manifest = {
        format: 'pathoalign-mask-segmentation',
        version: 1,
        dataset: dataset.name,
        pixel_encoding: {
          background: 0,
          ductal_carcinoma_in_situ: 1,
          invasive_carcinoma: 2,
          other: 3,
        },
        masks: exportedMasks,
        skipped: skippedMasks,
      }
      zipEntries.unshift({
        name: 'labels.json',
        blob: new Blob([JSON.stringify(manifest, null, 2)], {
          type: 'application/json;charset=utf-8',
        }),
      })
      const archive = await buildMaskZip(zipEntries)
      downloadBlob(archive, `${safeName(dataset.name)}_masks_training.zip`)
      pushToast(
        'Mask 批量导出完成',
        skippedMasks.length ? 'warning' : 'success',
        `ZIP 内成功 ${exportedMasks.length} 张，跳过 ${skippedMasks.length} 张；labels.json 记录类别编码和文件对应关系`,
      )
    } catch (error) {
      pushToast(
        'Mask 批量导出失败',
        'error',
        error instanceof Error ? error.message : String(error),
      )
    } finally {
      setMaskBatchExport(null)
    }
  }, [
    dataset.name,
    datasetStorageKey,
    legacyDatasetStorageKey,
    manualState.byGroup,
    maskGroups,
    pushToast,
  ])

  const annotationEditing = useMemo(
    () => ({
      active: annotationMode || maskMode,
      tool: annotationMode ? annotationTool : maskMode ? maskTool : 'pointer',
      brushRadius,
      activeGrade,
      offset: annotationOffset,
      imageOffset,
      // The legacy freehand tumor region layer is retired: lasso strokes now
      // edit the imported mask only, so no vector regions are rendered.
      regions: [],
      grades: manualGrades,
      autoGrades,
      featureKeys: ihcFeatureKeys,
      showGrades,
      maskEditing: maskMode && maskEditAvailable,
      onMaskEdit: handleMaskEdit,
      onGradeStart: handleGradeStart,
      onGrade: handleGradeCells,
    }),
    [
      activeGrade,
      annotationMode,
      annotationTool,
      brushRadius,
      handleGradeCells,
      handleGradeStart,
      handleMaskEdit,
      maskEditAvailable,
      maskMode,
      maskTool,
      ihcFeatureKeys,
      manualGrades,
      annotationOffset,
      imageOffset,
      autoGrades,
      showGrades,
    ],
  )

  const nudgeOffset = useCallback(
    (deltaX, deltaY) => {
      if (!selectedGroupId) return
      const setter =
        effectiveAlignTarget === 'image' ? setImageOffsets : setAnnotationOffsets
      setter((current) => {
        const existing = current[selectedGroupId] || { x: 0, y: 0 }
        return {
          ...current,
          [selectedGroupId]: {
            x: existing.x + deltaX,
            y: existing.y + deltaY,
          },
        }
      })
    },
    [effectiveAlignTarget, selectedGroupId],
  )

  useEffect(() => {
    // Dataset pixels use a top-left origin (y down), so ArrowUp decreases y.
    const arrowVectors = {
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
    }

    const handleKeyDown = (event) => {
      if (isImporting) return
      if (isEditableTarget(event.target)) return

      if (maskMode) {
        const modifier = event.ctrlKey || event.metaKey
        if (modifier && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          if (event.shiftKey) handleRedoAnnotations()
          else handleUndoAnnotations()
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setMaskMode(false)
          return
        }
        if (
          !modifier &&
          !event.altKey &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        ) {
          event.preventDefault()
          const currentIndex = dataset.groups.findIndex(
            (group) => group.id === selectedGroupId,
          )
          const direction = event.key === 'ArrowUp' ? -1 : 1
          const nextGroup = dataset.groups[currentIndex + direction]
          if (nextGroup) handleSelectGroup(nextGroup.id)
          return
        }
        if (!modifier && !event.altKey) {
          const toolKey = { l: 'lasso', b: 'brush', e: 'eraser' }[
            event.key.toLowerCase()
          ]
          if (toolKey) {
            event.preventDefault()
            handleSelectMaskTool(toolKey)
            return
          }
        }
        if (!modifier && !event.altKey && ['1', '2', '3'].includes(event.key)) {
          event.preventDefault()
          handleSelectMaskLabel(
            { 1: 'dcis', 2: 'invasive', 3: 'other' }[event.key],
          )
          return
        }
        // Left/right remain reserved while editing a Mask.
        if (arrowVectors[event.key]) {
          event.preventDefault()
          return
        }
      }

      if (annotationMode) {
        const modifier = event.ctrlKey || event.metaKey
        if (modifier && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          if (event.shiftKey) handleRedoAnnotations()
          else handleUndoAnnotations()
          return
        }
        if (!modifier && !event.altKey && ['1', '2', '3', '4'].includes(event.key)) {
          event.preventDefault()
          handleSelectGrade(GRADE_ORDER[Number(event.key) - 1])
          return
        }
        // In annotation mode ←/→ drive the DAB threshold; Shift jumps 0.01.
        if (
          !modifier &&
          !event.altKey &&
          (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
        ) {
          event.preventDefault()
          if (dabAvailable) {
            const step = event.shiftKey ? 0.01 : DAB_THRESHOLD_STEP
            const delta = event.key === 'ArrowRight' ? step : -step
            setDabThreshold((current) => clampDabThreshold(current + delta))
          }
          return
        }
        if (arrowVectors[event.key]) {
          event.preventDefault()
          return
        }
      }

      if (anchorMode) {
        if (event.key === 'Escape') {
          event.preventDefault()
          cancelAnchor()
        }
        return
      }
      // Image nudging is only enabled while the registration panel is open.
      if (!registrationOpen) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const direction = arrowVectors[event.key]
      if (!direction) return
      if (effectiveAlignTarget === 'annotation' && !currentGeojsonData) return
      if (effectiveAlignTarget === 'image' && !selectedGroup?.ihc) return

      event.preventDefault()
      nudgeOffset(direction.x, direction.y)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    anchorMode,
    annotationMode,
    cancelAnchor,
    currentGeojsonData,
    dabAvailable,
    dataset.groups,
    effectiveAlignTarget,
    handleRedoAnnotations,
    handleSelectGroup,
    handleSelectGrade,
    handleSelectMaskTool,
    handleSelectMaskLabel,
    handleUndoAnnotations,
    isImporting,
    maskMode,
    nudgeOffset,
    registrationOpen,
    selectedGroupId,
    selectedGroup?.ihc,
  ])

  // Restore hand-drawn annotations for the selected slice group.
  useEffect(() => {
    if (!selectedGroupId || !datasetStorageKey || !groupStorageKey) return
    if (manualState.byGroup[selectedGroupId]) return
    let cancelled = false
    const candidates = [
      [datasetStorageKey, groupStorageKey],
      [datasetStorageKey, legacyGroupStorageKey],
      [legacyDatasetStorageKey, groupStorageKey],
      [legacyDatasetStorageKey, legacyGroupStorageKey],
    ].filter(([datasetKey, groupKey], index, all) =>
      datasetKey && groupKey &&
      all.findIndex(([candidateDataset, candidateGroup]) =>
        candidateDataset === datasetKey && candidateGroup === groupKey,
      ) === index,
    )

    ;(async () => {
      let payload = null
      for (const [datasetKey, groupKey] of candidates) {
        payload = await loadGroupAnnotation(datasetKey, groupKey)
        if (payload) break
      }
      if (cancelled || !payload) return
      dispatchManual({
        type: 'hydrate',
        groupId: selectedGroupId,
        payload,
      })
    })()
    return () => {
      cancelled = true
    }
  }, [
    datasetStorageKey,
    groupStorageKey,
    legacyDatasetStorageKey,
    legacyGroupStorageKey,
    manualState.byGroup,
    selectedGroupId,
  ])

  // Debounced local persistence of regions and cell grades.
  useEffect(() => {
    if (!datasetStorageKey) return undefined
    const timer = window.setTimeout(() => {
      const snapshot = persistenceSnapshotRef.current
      if (!snapshot) return
      const currentDatasetKey = getDatasetStorageKey(snapshot.dataset)
      Object.entries(snapshot.manualState.byGroup).forEach(([groupId, payload]) => {
        const group = snapshot.dataset.groups.find((candidate) => candidate.id === groupId)
        const key = getGroupStorageKey(group)
        if (!key) return
        saveGroupAnnotation(currentDatasetKey, key, {
          region: payload.region,
          grades: payload.grades,
          maskOps: payload.maskOps || [],
          maskLabel: payload.maskLabel || 'other',
        })
      })
    }, 500)
    return () => window.clearTimeout(timer)
  }, [dataset.groups, datasetStorageKey, manualState.byGroup])

  useEffect(() => {
    const flushPending = () => {
      const snapshot = persistenceSnapshotRef.current
      if (!snapshot) return
      const currentDatasetKey = getDatasetStorageKey(snapshot.dataset)
      Object.entries(snapshot.manualState.byGroup).forEach(([groupId, payload]) => {
        const group = snapshot.dataset.groups.find((candidate) => candidate.id === groupId)
        const key = getGroupStorageKey(group)
        if (!key) return
        saveGroupAnnotation(currentDatasetKey, key, {
          region: payload.region,
          grades: payload.grades,
          maskOps: payload.maskOps || [],
          maskLabel: payload.maskLabel || 'other',
        })
      })
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPending()
    }
    window.addEventListener('pagehide', flushPending)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', flushPending)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const openImportPicker = useCallback(() => {
    if (isImporting) return
    setSourcesDialogOpen(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }, [isImporting])

  const openSourcesDialog = useCallback(() => {
    if (isImporting) return
    setSourcesDialogOpen(true)
  }, [isImporting])

  const runImport = async (entries, datasetName, options = {}) => {
    if (isImporting) return

    setIsImporting(true)
    setImportProgress({
      processed: 0,
      total: entries.length,
      stage: '正在扫描目录',
      fileName: '',
    })

    try {
      const importedWsi = await prepareYoloWsiImport(entries)
      if (importedWsi) {
        const manifest = importedWsi.manifest
        const caseName = manifest.slide_name || datasetName || 'IHC WSI'
        const previousUrls = new Set(objectUrlsRef.current)
        datasetEpochRef.current += 1
        imageCacheRef.current = {}
        geojsonCacheRef.current = {}
        setImageCache({})
        setGeojsonCache({})
        const group = {
          id: `wsi-${caseName}`,
          label: caseName,
          fullLabel: caseName,
          folderPath: '',
          he: null,
          ihc: null,
          heGeojson: null,
          ihcGeojson: null,
          geojson: null,
          mask: null,
          files: [],
          fileCount: entries.length,
          isManual: false,
          wsi: true,
        }
        const nextDataset = {
          name: datasetName || caseName,
          source: 'ihc-yolo-wsi',
          files: [],
          groups: [group],
          unmatched: [],
          stats: {
            total: entries.length,
            groups: 1,
            he: 0,
            ihc: 1,
            geojson: 1,
            mask: 0,
            matchedMask: 0,
            matchedGeojson: 1,
            duplicates: 0,
            pairs: 0,
            singles: 1,
            tilePairs: 0,
          },
        }
        setDataset(nextDataset)
        setWsiCase(importedWsi)
        setSelectedGroupId(group.id)
        setAnnotationOffsets({})
        setImageOffsets({})
        setAlignTarget('image')
        setAnchorMode(false)
        setAnchorPair(null)
        setRegistrationOpen(false)
        setAnnotationMode(false)
        setMaskMode(false)
        setAnnotationTool('pointer')
        setMaskTool('pointer')
        setStatsOpen(false)
        setLayerVisibility(createDefaultLayerVisibility())
        setMaskVisible(false)
        setSourcesDialogOpen(false)
        setSidebarOpen(false)
        dispatchManual({ type: 'reset' })
        setFitNonce((value) => value + 1)
        pushToast(
          'IHC_YOLO WSI 已载入',
          'success',
          `${manifest.stain || 'IHC'} · ${manifest.whole_slide_processed ? '整张切片' : 'ROI 区域'} · ${importedWsi.predictionTiles.length.toLocaleString()} 个预测图块`,
        )
        window.setTimeout(() => {
          previousUrls.forEach((url) => {
            URL.revokeObjectURL(url)
            objectUrlsRef.current.delete(url)
          })
        }, 1000)
        return
      }

      const { files, errors } = await prepareFiles(entries, {
        onProgress: (progress) => setImportProgress(progress),
      })

      if (!files.length) {
        throw new Error('没有找到可读取的 .tif / .tiff / .geojson 文件')
      }

      const grouped = groupFiles(files, {
        forceSingleGroup: Boolean(options.manual),
      })
      const nextDataset = {
        name: datasetName || '本地切片数据集',
        source: 'upload',
        files,
        ...grouped,
      }
      const preferredGroup =
        grouped.groups.find(
          (group) => group.he && group.ihc && group.geojson,
        ) ||
        grouped.groups.find((group) => group.he && group.ihc) ||
        grouped.groups[0] ||
        null

      // Invalidate all in-flight lazy loads from the previous dataset, then
      // release their display URLs once React has painted the new dataset.
      const previousUrls = new Set(objectUrlsRef.current)
      datasetEpochRef.current += 1
      imageCacheRef.current = {}
      geojsonCacheRef.current = {}
      setImageCache({})
      setGeojsonCache({})

      setDataset(nextDataset)
      setWsiCase(null)
      setSelectedGroupId(preferredGroup?.id || null)
      setAnnotationOffsets({})
      setImageOffsets({})
      setAlignTarget('image')
      setAnchorMode(false)
      setAnchorPair(null)
      setAnnotationMode(false)
      setMaskMode(false)
      setAnnotationTool('pointer')
      setMaskTool('pointer')
      setDabThreshold(DAB_THRESHOLD_DEFAULT)
      setShowGrades(true)
      setStatsOpen(false)
      dispatchManual({ type: 'reset' })
      setLayerVisibility(createDefaultLayerVisibility())
      setMaskVisible(false)
      setSourcesDialogOpen(false)
      setSidebarOpen(false)
      setFitNonce((value) => value + 1)

      if (preferredGroup) {
        pushToast(
          `已建立 ${grouped.groups.length} 个切片对比组`,
          'success',
          `${options.manual ? '手动配对完成。' : ''}匹配 ${grouped.stats.he} 张 HE、${grouped.stats.ihc} 张 IHC，${grouped.stats.matchedGeojson} 份标注已关联。图片与标注按需加载。`,
        )
      } else {
        pushToast(
          '未识别出 HE / IHC 切片组',
          'warning',
          '文件已保留在“未分组文件”中。请选择包含 he / ihc / he_geo / ihc_geo 子目录的上级目录，或检查文件名。',
        )
      }

      if (errors.length > 0) {
        const detail = errors
          .slice(0, 2)
          .map((error) => `${error.fileName}：${error.message}`)
          .join('；')
        pushToast(`${errors.length} 个文件解析失败`, 'warning', detail)
      }

      window.setTimeout(() => {
        previousUrls.forEach((url) => {
          URL.revokeObjectURL(url)
          objectUrlsRef.current.delete(url)
        })
      }, 1000)
    } catch (error) {
      pushToast(
        '数据导入失败',
        'error',
        error instanceof Error ? error.message : String(error),
      )
    } finally {
      setIsImporting(false)
      window.setTimeout(() => setImportProgress(null), 180)
    }
  }

  const handleFolderSelection = async (event) => {
    // Copy the FileList before resetting the input. Resetting a file input can
    // invalidate its live FileList, leaving the picker apparently unresponsive.
    const selectedFiles = Array.from(event.target.files || [])
    event.target.value = ''
    if (!selectedFiles.length) return
    await runImport(selectedFiles, getDatasetFolderName(selectedFiles))
  }

  const handleSourceImport = (entries, datasetName, options = {}) => {
    setSourcesDialogOpen(false)
    runImport(entries, datasetName, options)
  }

  useEffect(() => {
    if (sourcesDialogOpen || isImporting) return undefined

    let dragDepth = 0
    const hasFiles = (event) =>
      Array.from(event.dataTransfer?.types || []).includes('Files')

    const handleDragEnter = (event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      dragDepth += 1
      setDragActive(true)
    }

    const handleDragOver = (event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }

    const handleDragLeave = (event) => {
      if (!hasFiles(event)) return
      dragDepth = Math.max(0, dragDepth - 1)
      if (dragDepth === 0) setDragActive(false)
    }

    const handleDragEnd = () => {
      dragDepth = 0
      setDragActive(false)
    }

    const handleDrop = async (event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      event.stopPropagation()
      dragDepth = 0
      setDragActive(false)

      try {
        const droppedEntries = await collectDroppedEntries(event.dataTransfer)
        if (!droppedEntries.length) {
          throw new Error('没有找到可读取的 TIFF / GeoJSON 文件')
        }

        const wsiManifest = droppedEntries.find(
          (entry) =>
            entry.file?.name?.toLowerCase() === 'image_view_wsi.json',
        )
        if (wsiManifest) {
          const folderName = String(wsiManifest.path || '')
            .split('/')
            .slice(-2, -1)[0]
          await runImport(
            droppedEntries,
            folderName || 'IHC_YOLO WSI',
          )
          return
        }

        const { slots, unclassified } = splitEntriesByRole(droppedEntries)
        if (!slots.heImages.length || !slots.ihcImages.length) {
          setSourcesDialogOpen(true)
          pushToast(
            '自动识别不完整',
            'warning',
            '拖入内容中没有同时识别出 HE 和 IHC 图像，请在导入窗口中手动选择或拖到对应卡片。',
          )
          return
        }

        const importEntries = []
        Object.entries(DROP_ROLE_CONFIG).forEach(([key, config]) => {
          ;(slots[key] || []).forEach((entry) => {
            importEntries.push({
              file: entry.file,
              role: config.role,
              annotationSide: config.annotationSide,
              path: `${config.prefix}/${entry.path}`,
            })
          })
        })
        unclassified.forEach((entry) => {
          importEntries.push({ file: entry.file, path: entry.path })
        })

        const manual =
          slots.heImages.length === 1 &&
          slots.ihcImages.length === 1 &&
          slots.heGeojson.length <= 1 &&
          slots.ihcGeojson.length <= 1

        const folderNames = new Set()
        droppedEntries.forEach((entry) => {
          const dirs = entry.path.split('/').slice(0, -1)
          const folder = dirs[dirs.length - 1]
          if (folder) folderNames.add(folder)
        })
        const datasetName =
          folderNames.size === 1
            ? [...folderNames][0]
            : manual
              ? '手动配对切片'
              : '拖入切片数据'

        if (unclassified.length > 0) {
          pushToast(
            `${unclassified.length} 个文件未自动归类`,
            'warning',
            '其余文件已导入，未识别文件会出现在“未分组文件”中。',
          )
        }
        await runImport(importEntries, datasetName, { manual })
      } catch (error) {
        pushToast(
          '拖入导入失败',
          'error',
          error instanceof Error ? error.message : String(error),
        )
      }
    }

    window.addEventListener('dragenter', handleDragEnter)
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('dragend', handleDragEnd)
    window.addEventListener('drop', handleDrop)

    return () => {
      window.removeEventListener('dragenter', handleDragEnter)
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('dragend', handleDragEnd)
      window.removeEventListener('drop', handleDrop)
      setDragActive(false)
    }
  }, [isImporting, pushToast, sourcesDialogOpen])

  const handleExport = useCallback(() => {
    if (!currentGeojsonData || !resolvedIhcAnnotationFile) {
      pushToast('当前切片组没有可导出的 IHC GeoJSON', 'warning')
      return
    }
    try {
      const graded = applyGradesToFeatureCollection(currentGeojsonData, {
        keys: ihcFeatureKeys,
        grades: manualGrades,
        autoGrades,
        dabThreshold,
      })
      const name = downloadGeoJSON(
        graded,
        resolvedIhcAnnotationFile.name,
        annotationOffset.x,
        annotationOffset.y,
      )
      const gradeSummary = gradedCount
        ? ` · ${gradedCount} 个细胞核已手动分级`
        : ''
      pushToast(
        '配准结果已导出',
        'success',
        `${name} · 标测偏移 X ${formatSigned(annotationOffset.x)} / Y ${formatSigned(annotationOffset.y)} px · DAB 阈值 ${dabThreshold.toFixed(3)}${gradeSummary}`,
      )
    } catch (error) {
      pushToast(
        '导出失败',
        'error',
        error instanceof Error ? error.message : String(error),
      )
    }
  }, [
    annotationOffset.x,
    annotationOffset.y,
    autoGrades,
    currentGeojsonData,
    dabThreshold,
    gradedCount,
    ihcFeatureKeys,
    manualGrades,
    pushToast,
    resolvedIhcAnnotationFile,
  ])

  const handleRestoreDemo = useCallback(() => {
    if (isImporting) return
    const demo = createDemoDataset()
    const urls = new Set(objectUrlsRef.current)
    datasetEpochRef.current += 1
    imageCacheRef.current = {}
    geojsonCacheRef.current = {}
    setImageCache({})
    setGeojsonCache({})
    setDataset(demo)
    setWsiCase(null)
    setSelectedGroupId(demo.groups[0]?.id || null)
    setAnnotationOffsets({})
    setImageOffsets({})
    setAlignTarget('image')
    setAnchorMode(false)
    setAnchorPair(null)
    setAnnotationMode(false)
    setMaskMode(false)
    setAnnotationTool('pointer')
    setMaskTool('pointer')
    setDabThreshold(DAB_THRESHOLD_DEFAULT)
    setShowGrades(true)
    setStatsOpen(false)
    dispatchManual({ type: 'reset' })
    setLayerVisibility(createDefaultLayerVisibility())
    setMaskVisible(false)
    setSidebarOpen(false)
    setFitNonce((value) => value + 1)

    window.setTimeout(() => {
      urls.forEach((url) => {
        URL.revokeObjectURL(url)
        objectUrlsRef.current.delete(url)
      })
    }, 500)
    pushToast(
      '已载入内置演示病例',
      'info',
      `${demo.groups.length} 个 HE / IHC 配对病例可直接查看。`,
    )
  }, [isImporting, pushToast])

  const hasFiles = dataset.files.length > 0

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#1e1e1e] text-[#cccccc]">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        accept=".tif,.tiff,.png,.geojson,.json,.bin"
        onChange={handleFolderSelection}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      <TopBar
        syncEnabled={syncEnabled}
        onToggleSync={() => setSyncEnabled((value) => !value)}
        viewLayout={viewLayout}
        onChangeViewLayout={handleChangeViewLayout}
        onImport={openSourcesDialog}
        onExport={handleExport}
        canExport={canExport}
        isImporting={isImporting}
        exportFileName={registeredFileName}
        onToggleSidebar={() => setSidebarOpen((value) => !value)}
        onOpenHelp={() => setHelpOpen(true)}
        topBarState={topBarState}
        onCycleTopBar={handleCycleTopBar}
        dataset={dataset}
        selectedGroup={selectedGroup}
        wsiMode={Boolean(wsiCase)}
      />

      <div className="relative flex min-h-0 flex-1">
        {sidebarOpen && (
          <button
            type="button"
            aria-label="关闭文件目录"
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 z-30 bg-black/45 backdrop-blur-[1px] min-[960px]:hidden"
          />
        )}
        <div
          className={`absolute inset-y-0 left-0 z-40 shadow-[18px_0_50px_rgba(0,0,0,0.4)] min-[960px]:static min-[960px]:z-auto min-[960px]:flex min-[960px]:shadow-none ${
            sidebarOpen ? 'flex' : 'hidden'
          }`}
        >
          <Sidebar
            dataset={dataset}
            selectedGroupId={selectedGroupId}
            selectedGroup={selectedGroup}
            onSelectGroup={handleSelectGroup}
            onImport={openSourcesDialog}
            onRestoreDemo={handleRestoreDemo}
            isImporting={isImporting}
            sidebarState={sidebarState}
            onCycleSidebar={handleCycleSidebar}
          />
        </div>

        <main className="flex min-w-0 flex-1 flex-col bg-[#1e1e1e]">
          {selectedGroup ? (
            wsiCase ? (
              <div className="grid min-h-0 flex-1 gap-3 p-3">
                <YoloWsiViewer caseData={wsiCase} fitNonce={fitNonce} />
              </div>
            ) : (
            <>
              <CaseStrip
                selectedGroup={selectedGroup}
                annotation={resolvedIhcAnnotationFile}
                annotationLoading={annotationLoading}
                annotationError={annotationError}
                annotationOffset={annotationOffset}
                imageOffset={imageOffset}
                alignTarget={effectiveAlignTarget}
                hasIhcImage={Boolean(selectedGroup?.ihc)}
                hasIhcAnnotation={Boolean(ihcAnnotationDescriptor)}
                onSelectAlignTarget={handleSelectAlignTarget}
                onResetOffset={handleResetOffset}
                anchorMode={anchorMode}
                anchorPair={anchorPair}
                onToggleAnchorMode={handleToggleAnchorMode}
                onFinishAnchor={finishAnchor}
                onCancelAnchor={cancelAnchor}
                anchorsDisabled={viewLayout !== 'split' || annotationMode || maskMode}
                annotationMode={annotationMode}
                onToggleAnnotationMode={handleToggleAnnotationMode}
                manualAnnotationCount={gradedCount}
                registrationOpen={registrationOpen}
                onToggleRegistration={handleToggleRegistration}
                maskAvailable={Boolean(selectedGroup?.mask)}
                maskMode={maskMode}
                onToggleMaskMode={handleToggleMaskMode}
                toolbar={
                  annotationMode ? (
                    <AnnotationBar
                      embedded
                      tool={annotationTool}
                      onSelectTool={handleSelectAnnotationTool}
                      activeGrade={activeGrade}
                      onSelectGrade={handleSelectGrade}
                      canGrade={canGrade}
                      annotationFillOpacity={annotationFillOpacity}
                      onAnnotationFillOpacityChange={handleChangeAnnotationFillOpacity}
                      dabThreshold={dabThreshold}
                      onDabThresholdChange={handleDabThresholdChange}
                      dabAvailable={dabAvailable}
                      gradedCount={gradedCount}
                      canUndo={canUndo}
                      canRedo={canRedo}
                      onUndo={handleUndoAnnotations}
                      onRedo={handleRedoAnnotations}
                      onClearGrades={handleClearGrades}
                      onClose={handleToggleAnnotationMode}
                    />
                  ) : maskMode && selectedGroup?.mask ? (
                    <MaskBar
                      embedded
                      tool={maskTool}
                      onSelectTool={handleSelectMaskTool}
                      brushRadius={brushRadius}
                      onBrushRadiusChange={setBrushRadius}
                      maskVisible={maskVisible}
                      onToggleMask={handleToggleMask}
                      maskOpacity={maskOpacity}
                      onMaskOpacityChange={handleChangeMaskOpacity}
                      maskOpCount={maskOps.length}
                      canUndo={canUndo}
                      canRedo={canRedo}
                      onUndo={handleUndoAnnotations}
                      onRedo={handleRedoAnnotations}
                      onClearMask={handleClearMask}
                      canExportMask={canExportMask}
                      onExportMask={handleExportMask}
                      canExportTrainingMask={canExportMask}
                      onExportTrainingMask={handleExportTrainingMask}
                      batchMaskCount={maskGroups.length}
                      batchExporting={Boolean(maskBatchExport)}
                      batchExportProgress={maskBatchExport}
                      onExportAllMasks={handleExportAllMasks}
                      maskLabel={maskLabel}
                      onSelectMaskLabel={handleSelectMaskLabel}
                      onClose={handleToggleMaskMode}
                    />
                  ) : null
                }
              />

              {viewLayout === 'overlay' ? (
                <div className="grid min-h-0 flex-1 gap-3 p-3">
                  <OverlayViewer
                    heImageFile={resolvedHeFile}
                    ihcImageFile={resolvedIhcFile}
                    annotationLayers={heViewAnnotations}
                    annotationOffsets={annotationLayerOffsets}
                    imageOffset={imageOffset}
                    heOpacity={overlayOpacity.he}
                    ihcOpacity={overlayOpacity.ihc}
                    onOpacityChange={handleChangeOverlayOpacity}
                    activeTarget={effectiveAlignTarget}
                    activeOffset={activeOffset}
                    fitNonce={fitNonce}
                    onResetOffset={handleResetOffset}
                    onToggleAnnotationLayer={handleToggleHeViewLayer}
                    annotation={annotationEditing}
                    annotationFillOpacity={annotationFillOpacity}
                    maskFile={viewMaskFile}
                    maskVisible={maskVisible}
                    maskOpacity={maskOpacity}
                  />
                </div>
              ) : viewLayout === 'ihc-focus' || viewLayout === 'he-focus' ? (
                <div
                  className={`grid min-h-0 flex-1 gap-3 p-3 ${
                    viewLayout === 'ihc-focus' ? 'grid-cols-1' : 'grid-cols-1'
                  }`}
                >
                  {viewLayout === 'ihc-focus' ? (
                    <SliceViewer
                      kind="ihc"
                      viewIndex={2}
                      imageFile={resolvedIhcFile}
                      annotationLayers={ihcViewAnnotations}
                      annotationOffsets={annotationLayerOffsets}
                      imageOffset={imageOffset}
                      activeTarget={effectiveAlignTarget}
                      activeOffset={activeOffset}
                      fitNonce={fitNonce}
                      onMapReady={handleRegisterMap}
                      onViewChange={handleMapViewChange}
                      onZoomAnim={handleMapZoomAnim}
                      onResetOffset={handleResetOffset}
                      onToggleAnnotationLayer={handleToggleIhcViewLayer}
                      anchorMode={anchorMode}
                      anchorPair={anchorPair}
                      onAnchorPlace={handleAnchorPlace}
                      onAnchorDrag={handleAnchorDrag}
                      annotation={annotationEditing}
                      annotationFillOpacity={annotationFillOpacity}
                      maskFile={viewMaskFile}
                      maskVisible={maskVisible}
                      maskOpacity={maskOpacity}
                    />
                  ) : (
                    <SliceViewer
                      kind="he"
                      viewIndex={1}
                      imageFile={resolvedHeFile}
                      annotationLayers={heViewAnnotations}
                      annotationOffsets={annotationLayerOffsets}
                      imageOffset={EMPTY_OFFSET}
                      fitNonce={fitNonce}
                      onMapReady={handleRegisterMap}
                      onViewChange={handleMapViewChange}
                      onZoomAnim={handleMapZoomAnim}
                      onResetOffset={NOOP}
                      onToggleAnnotationLayer={handleToggleHeViewLayer}
                      anchorMode={anchorMode}
                      anchorPair={anchorPair}
                      onAnchorPlace={handleAnchorPlace}
                      onAnchorDrag={handleAnchorDrag}
                      annotation={annotationEditing}
                      annotationFillOpacity={annotationFillOpacity}
                      maskFile={viewMaskFile}
                      maskVisible={maskVisible}
                      maskOpacity={maskOpacity}
                    />
                  )}
                </div>
              ) : (
                <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 p-3">
                  <SliceViewer
                    kind="he"
                    viewIndex={1}
                    imageFile={resolvedHeFile}
                    annotationLayers={heViewAnnotations}
                    annotationOffsets={annotationLayerOffsets}
                    imageOffset={EMPTY_OFFSET}
                    fitNonce={fitNonce}
                    onMapReady={handleRegisterMap}
                    onViewChange={handleMapViewChange}
                    onZoomAnim={handleMapZoomAnim}
                    onResetOffset={NOOP}
                    onToggleAnnotationLayer={handleToggleHeViewLayer}
                    anchorMode={anchorMode}
                    anchorPair={anchorPair}
                    onAnchorPlace={handleAnchorPlace}
                    onAnchorDrag={handleAnchorDrag}
                    annotation={annotationEditing}
                    annotationFillOpacity={annotationFillOpacity}
                    maskFile={viewMaskFile}
                    maskVisible={maskVisible}
                    maskOpacity={maskOpacity}
                  />
                  <SliceViewer
                    kind="ihc"
                    viewIndex={2}
                    imageFile={resolvedIhcFile}
                    annotationLayers={ihcViewAnnotations}
                    annotationOffsets={annotationLayerOffsets}
                    imageOffset={imageOffset}
                    activeTarget={effectiveAlignTarget}
                    activeOffset={activeOffset}
                    fitNonce={fitNonce}
                    onMapReady={handleRegisterMap}
                    onViewChange={handleMapViewChange}
                    onZoomAnim={handleMapZoomAnim}
                    onResetOffset={handleResetOffset}
                    onToggleAnnotationLayer={handleToggleIhcViewLayer}
                    anchorMode={anchorMode}
                    anchorPair={anchorPair}
                    onAnchorPlace={handleAnchorPlace}
                    onAnchorDrag={handleAnchorDrag}
                    annotation={annotationEditing}
                    annotationFillOpacity={annotationFillOpacity}
                    maskFile={viewMaskFile}
                    maskVisible={maskVisible}
                    maskOpacity={maskOpacity}
                  />
                </div>
              )}
            </>
            )
          ) : (
            <WorkspaceEmpty
              hasFiles={hasFiles}
              onImport={openSourcesDialog}
              onRestoreDemo={handleRestoreDemo}
            />
          )}
        </main>

        {selectedGroup && !wsiCase && (
          <StatsPanel
            groupLabel={selectedGroup?.label}
            stats={gradeStats}
            collapsed={!statsOpen}
            onToggleCollapsed={() => setStatsOpen((value) => !value)}
          />
        )}
      </div>

      {helpOpen && (
        <Suspense fallback={null}>
          <HelpDialog onClose={() => setHelpOpen(false)} />
        </Suspense>
      )}

      {dragActive && !sourcesDialogOpen && !isImporting && (
        <div className="pointer-events-none fixed inset-0 z-[9100] flex items-center justify-center bg-[#0d1014]/72 p-6 backdrop-blur-[2px]">
          <div className="flex max-w-[430px] flex-col items-center rounded-2xl border border-[#4c6e9f]/70 bg-[#232b35]/96 px-8 py-7 text-center shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#6b92c6]/60 bg-[#2c3d52] text-[#a9ceff]">
              <UploadCloud className="h-7 w-7" strokeWidth={1.5} />
            </div>
            <h2 className="mt-4 text-[15px] font-medium text-[#e6eef8]">
              松开以导入 HE / IHC 数据或 IHC_YOLO WSI
            </h2>
            <p className="mt-2 text-[10px] leading-5 text-[#8e9cad]">
              支持四个文件夹、四个单文件，或包含 he / ihc / *_geo 子目录的上级目录。
              拖入后会自动识别并匹配；如需手动分配，请使用导入窗口。
            </p>
          </div>
        </div>
      )}

      {sourcesDialogOpen && (
        <Suspense fallback={null}>
          <ImportSourcesDialog
            onClose={() => setSourcesDialogOpen(false)}
            onImport={handleSourceImport}
            onSingleFolder={() => {
              setSourcesDialogOpen(false)
              openImportPicker()
            }}
          />
        </Suspense>
      )}

      {isImporting && <ImportOverlay progress={importProgress} />}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
