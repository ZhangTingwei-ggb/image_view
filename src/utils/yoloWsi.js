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

/**
 * Resolve an IHC_YOLO whole-slide output folder using its image_view manifest.
 * Only the archive, point GeoJSON and prediction GeoJSON files are retained;
 * the patch TIFFs and raw CSV outputs are not needed by the website viewer.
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
    manifest?.version !== 1 ||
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
  const pointsFile = findAsset(manifest.points_file)
  const predictionTiles = (manifest.prediction_tiles || [])
    .map((tile) => {
      const fileObject = findAsset(tile.file, false)
      return fileObject
        ? {
            ...tile,
            file: tile.file,
            fileObject,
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
    !imageWidth ||
    !imageHeight ||
    !tileSize ||
    !Number.isInteger(maxLevel) ||
    maxLevel < 0
  ) {
    throw new Error('IHC_YOLO WSI 清单中的图像金字塔尺寸无效')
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
    predictionTiles,
  }
}
