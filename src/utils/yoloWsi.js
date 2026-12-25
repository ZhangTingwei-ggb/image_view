import { validWsiThresholds } from './wsiDab.js'

function normalizePath(path = '') {
  return String(path)
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
}

function getEntry(entry) {
  if (entry?.file) {
    return {
      file: entry.file,
      path: normalizePath(
        entry.path || entry.file.webkitRelativePath || entry.file.name,
      ),
    }
  }
  if (entry && typeof entry.name === 'string') {
    return {
      file: entry,
      path: normalizePath(entry.webkitRelativePath || entry.name),
    }
  }
  return null
}

function joinPath(directory, file) {
  return normalizePath([directory, file].filter(Boolean).join('/'))
}

// summary.json is optional. Never block browsing on a missing or stale summary.
async function readSummary(file, manifest) {
  if (!file) return null
  try {
    const summary = JSON.parse(await file.text())
    const grid = summary.grid
    const [x, y] = manifest.grid_origin_level0 || [0, 0]
    if (
      (summary.mode && summary.mode !== 'wsi') ||
      (summary.stain && manifest.stain && summary.stain !== manifest.stain) ||
      (summary.whole_slide_processed != null &&
        summary.whole_slide_processed !== manifest.whole_slide_processed) ||
      (summary.wsi && manifest.slide_name &&
        normalizePath(summary.wsi).split('/').pop() !== manifest.slide_name) ||
      (grid && (grid.nx !== Number(manifest.image.width) || grid.ny !== Number(manifest.image.height) ||
        grid.x !== x || grid.y !== y || !Number.isFinite(grid.width) || !Number.isFinite(grid.height) ||
        grid.width <= 0 || grid.height <= 0))
    ) return null
    const counts = [summary.grade_0, summary.grade_1, summary.grade_2, summary.grade_3]
    const valid = counts.every((n) => Number.isSafeInteger(n) && n >= 0) &&
      counts.reduce((sum, n) => sum + n, 0) === summary.nuclei
    return { grid, counts: valid ? counts : null, thresholds: summary.calibration?.thresholds }
  } catch {
    return null
  }
}

/**
 * Resolve an IHC_YOLO whole-slide output folder using its image_view manifest.
 * Patch TIFFs and raw CSV outputs are not needed by the website viewer.
 */
export async function prepareYoloWsiImport(entries) {
  const files = Array.from(entries || []).map(getEntry).filter(Boolean)
  const manifestEntry = files.find(
    ({ file }) => file.name.toLowerCase() === 'image_view_wsi.json',
  )
  if (!manifestEntry) return null

  let manifest
  try {
    manifest = JSON.parse(await manifestEntry.file.text())
  } catch (error) {
    throw new Error(
      `IHC_YOLO WSI 清单无法解析：${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }
  if (
    manifest?.format !== 'pathoalign-wsi' ||
    ![1, 2].includes(manifest?.version) ||
    !manifest?.image ||
    !manifest.image.tiles ||
    typeof manifest.image.tiles !== 'object' ||
    Array.isArray(manifest.image.tiles) ||
    !Array.isArray(manifest.prediction_tiles)
  ) {
    throw new Error('image_view_wsi.json 不是受支持的 IHC_YOLO WSI 清单')
  }

  const manifestDirectory = manifestEntry.path.split('/').slice(0, -1).join('/')
  const byPath = new Map(files.map((entry) => [entry.path, entry.file]))
  const findAsset = (relativePath, required = true) => {
    const file = byPath.get(joinPath(manifestDirectory, relativePath))
    if (file || !required) return file || null
    throw new Error(`WSI 导入缺少文件：${relativePath}`)
  }

  const archiveFile = findAsset(manifest.image.file)
  const pointsFile = findAsset(manifest.points_file || 'points.geojson', false)
  // An old compact run can gain a dab.bin without rewriting its original manifest.
  const compact = manifest.version === 2 && String(manifest.points_file).endsWith('.bin')
  const dabFile = compact ? findAsset(manifest.dab_file || 'dab.bin', false) : null
  const analysisPoints = compact && !dabFile ? findAsset('points.geojson', false) : null
  const predictionTiles = manifest.prediction_tiles
    .map((tile, tileIndex) => {
      if (!tile?.file || !Array.isArray(tile.origin_grid) || tile.origin_grid.length !== 2 ||
        !tile.origin_grid.every((value) => Number.isFinite(Number(value))) ||
        ![tile.width, tile.height].every((value) => Number.isFinite(Number(value)) && value > 0)) {
        return null
      }
      const fileObject = findAsset(tile.file, false)
      const hasRange = tile.offset != null || tile.length != null
      const offset = hasRange ? Number(tile.offset) : null
      const length = hasRange ? Number(tile.length) : null
      if (hasRange && (!Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(length) || length <= 0 ||
        (fileObject && offset + length > fileObject.size))) return null
      return fileObject
        ? {
            ...tile,
            tileIndex,
            file: tile.file,
            fileObject,
            offset,
            length,
            origin_grid: tile.origin_grid.map(Number),
            width: Number(tile.width),
            height: Number(tile.height),
          }
        : null
    })
    .filter(Boolean)

  const imageWidth = Number(manifest.image.width)
  const imageHeight = Number(manifest.image.height)
  const tileSize = Number(manifest.image.tile_size)
  const maxLevel = Number(manifest.image.max_level)
  if (
    ![imageWidth, imageHeight, tileSize].every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isInteger(maxLevel) ||
    maxLevel < 0 || maxLevel > 52
  ) {
    throw new Error('IHC_YOLO WSI 清单中的图像金字塔尺寸无效')
  }

  const summary = await readSummary(findAsset('summary.json', false), manifest)
  const grid = summary?.grid
  const origin = manifest.grid_origin_level0 ?? [0, 0]
  const mpp = manifest.level0_mpp ?? [1, 1]
  const target = Number(manifest.target_mpp ?? 1)
  if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite) ||
      !Array.isArray(mpp) || mpp.length !== 2 ||
      ![...mpp, target].every((n) => Number.isFinite(n) && n > 0)) {
    throw new Error('IHC_YOLO WSI 清单中的坐标原点或像素尺寸无效')
  }

  return {
    manifest: {
      ...manifest,
      image: {
        ...manifest.image,
        width: imageWidth,
        height: imageHeight,
        tile_size: tileSize,
        max_level: maxLevel,
      },
      prediction_tiles: predictionTiles,
    },
    archiveFile,
    pointsFile,
    dabFile,
    analysisPoints,
    gradeThresholds: validWsiThresholds(manifest.grade_thresholds) ? manifest.grade_thresholds
      : validWsiThresholds(summary?.thresholds) ? summary.thresholds : null,
    tileCount: manifest.prediction_tiles.length,
    predictionTiles,
    missingContours: manifest.prediction_tiles.length - predictionTiles.length,
    summaryCounts: summary?.counts ?? null,
    // The exporter maps pixel centers through the *rounded* prediction grid.
    // Use its exact inverse where available, including for nonzero ROI origins.
    pointTransform: {
      originX: origin[0], originY: origin[1],
      scaleX: grid ? imageWidth / grid.width : mpp[0] / target,
      scaleY: grid ? imageHeight / grid.height : mpp[1] / target,
      width: imageWidth, height: imageHeight,
    },
  }
}
