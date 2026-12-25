import { CELL_SIZE, readAnalysisScores, readPointBatches, WsiPointIndex, wsiGrade } from './wsiPoints.js'
import { gradeFromDab, readPackedDab, wsiDabValue, wsiNucleusId } from './wsiDab.js'

export const OVERLAY_SIZE = 384
const CONTOUR_CACHE_SIZE = 56
const PACKED_CONTOUR_MAGIC = 'PAWSCN01'
const PACKED_CONTOUR_HEADER = 16

class DabContourError extends Error {}

async function readDab(data, count, onProgress) {
  if (data.dabFile) return readPackedDab(data.dabFile, count, data.tileCount)
  if (!data.analysisPoints) return null
  // The old compact archive has no point offsets. Read just the tile headers,
  // in bounded batches, to recover its exact per-tile order for --keep-analysis.
  const tiles = data.analysisTiles
  if (tiles.length && tiles.length !== data.tileCount) throw new Error('缺少匹配 DAB 明细所需的轮廓图块')
  const starts = new Uint32Array(tiles.length + 1)
  for (let i = 0; i < tiles.length; i += 32) {
    const headers = await Promise.all(tiles.slice(i, i + 32).map(({ fileObject, offset }) =>
      fileObject.slice(offset, offset + PACKED_CONTOUR_HEADER).arrayBuffer()))
    for (const [j, header] of headers.entries()) {
      if (header.byteLength !== PACKED_CONTOUR_HEADER ||
          new TextDecoder().decode(new Uint8Array(header, 0, 8)) !== PACKED_CONTOUR_MAGIC) {
        throw new Error('无法匹配 DAB 明细与轮廓')
      }
      const size = new DataView(header).getUint32(8, true)
      if (!size || starts[i + j] + size > count) throw new Error('DAB 轮廓核数不一致')
      starts[i + j + 1] = starts[i + j] + size
    }
    onProgress(0.1 * (i + headers.length) / tiles.length)
  }
  if (tiles.length && starts[tiles.length] !== count) throw new Error('DAB 轮廓核数不一致')
  const values = await readAnalysisScores(data.analysisPoints, data.file, data.transform, count,
    (fraction) => onProgress(0.1 + fraction * 0.9))
  return { values, starts }
}

// Cache geometry independently of thresholds. A block can contain several nuclei
// of the same original grade that move to different grades when a cutoff changes.
function addContour(blocks, x, y, grade, id, dab) {
  const key = `${Math.floor(x / CELL_SIZE)}:${Math.floor(y / CELL_SIZE)}`
  let block = blocks.get(key)
  if (!block) {
    block = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, paths: [] }
    blocks.set(key, block)
  }
  const path = new Path2D()
  block.paths.push({ path, grade, id, dab })
  return { block, path }
}

function addVertex(block, path, i, x, y) {
  block.left = Math.min(block.left, x)
  block.top = Math.min(block.top, y)
  block.right = Math.max(block.right, x)
  block.bottom = Math.max(block.bottom, y)
  if (i === 0) path.moveTo(x, y)
  else path.lineTo(x, y)
}

function compileContours(features, [ox, oy]) {
  const blocks = new Map()
  for (const feature of features) {
    const geometry = feature?.geometry
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
    const grade = wsiGrade(feature?.properties)
    const id = wsiNucleusId(feature?.properties)
    const dab = wsiDabValue(feature?.properties)
    let shape
    for (const polygon of polygons) {
      for (const ring of polygon) {
        if (!ring?.length) continue
        shape ??= addContour(blocks, ox + ring[0][0], oy + ring[0][1], grade, id, dab)
        const { block, path } = shape
        for (let i = 0; i < ring.length; i++) {
          addVertex(block, path, i, ox + ring[i][0] + 0.5, oy + ring[i][1] + 0.5)
        }
        path.closePath()
      }
    }
  }
  return { blocks: [...blocks.values()] }
}

function compilePackedContours(buffer, [ox, oy]) {
  const bytes = new Uint8Array(buffer)
  if (bytes.byteLength < PACKED_CONTOUR_HEADER ||
    new TextDecoder().decode(bytes.subarray(0, 8)) !== PACKED_CONTOUR_MAGIC) {
    throw new Error('核轮廓二进制文件头无效')
  }
  const view = new DataView(buffer)
  const featureCount = view.getUint32(8, true)
  const coordinateWidth = view.getUint8(12)
  if (coordinateWidth !== 2 && coordinateWidth !== 4) throw new Error('核轮廓坐标格式无效')
  let offset = PACKED_CONTOUR_HEADER
  const blocks = new Map()
  for (let feature = 0; feature < featureCount; feature++) {
    if (offset + 3 > bytes.byteLength) throw new Error('核轮廓记录不完整')
    const grade = view.getUint8(offset)
    const ringCount = view.getUint16(offset + 1, true)
    offset += 3
    if (grade > 3 || ringCount < 1) throw new Error('核轮廓分级或环数无效')
    let shape
    for (let ringIndex = 0; ringIndex < ringCount; ringIndex++) {
      if (offset + 4 > bytes.byteLength) throw new Error('核轮廓点数不完整')
      const pointCount = view.getUint32(offset, true)
      offset += 4
      const ringBytes = pointCount * coordinateWidth * 2
      if (pointCount < 3 || !Number.isSafeInteger(ringBytes) || offset + ringBytes > bytes.byteLength) {
        throw new Error('核轮廓坐标长度无效')
      }
      const readCoordinate = coordinateWidth === 2
        ? (position) => view.getUint16(position, true)
        : (position) => view.getUint32(position, true)
      shape ??= addContour(blocks, ox + readCoordinate(offset), oy + readCoordinate(offset + coordinateWidth), grade, feature)
      const { block, path } = shape
      for (let point = 0; point < pointCount; point++) {
        const position = offset + point * coordinateWidth * 2
        const x = ox + readCoordinate(position) + 0.5
        const y = oy + readCoordinate(position + coordinateWidth) + 0.5
        addVertex(block, path, point, x, y)
      }
      path.closePath()
      offset += ringBytes
    }
  }
  if (offset !== bytes.byteLength) throw new Error('核轮廓文件包含多余数据')
  return { blocks: [...blocks.values()], featureCount }
}

function createContourCache(onError) {
  const cache = new Map()
  return async (tile) => {
    const cacheKey = tile.offset == null
      ? tile.file
      : `${tile.file}@${tile.offset}:${tile.length}`
    let compiled = cache.get(cacheKey)
    if (!compiled) {
      try {
        if (tile.offset == null) {
          const collection = JSON.parse(await tile.fileObject.text())
          compiled = compileContours(collection.features, tile.origin_grid)
        } else {
          const bytes = await tile.fileObject.slice(
            tile.offset, tile.offset + tile.length,
          ).arrayBuffer()
          compiled = compilePackedContours(bytes, tile.origin_grid)
        }
      } catch {
        compiled = { blocks: [] }
        onError()
      }
    }
    cache.delete(cacheKey)
    cache.set(cacheKey, compiled)
    if (cache.size > CONTOUR_CACHE_SIZE) cache.delete(cache.keys().next().value)
    return compiled
  }
}

async function drawContours(ctx, getBlocks, tiles, bounds, scale, colors, index, thresholds) {
  const pad = 1 / scale
  ctx.scale(scale, scale)
  ctx.translate(-bounds.left, -bounds.top)
  ctx.lineWidth = 1.1 / scale
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 0.95
  let previousGrade = -1
  for (const tile of tiles) {
    const { blocks, featureCount } = await getBlocks(tile)
    const start = index?.tileStarts?.[tile.tileIndex]
    if (thresholds && featureCount != null &&
        index.tileStarts?.[tile.tileIndex + 1] - start !== featureCount) {
      throw new DabContourError('DAB 与轮廓图块不匹配')
    }
    for (const block of blocks) {
      if (block.left > bounds.right + pad || block.right < bounds.left - pad ||
        block.top > bounds.bottom + pad || block.bottom < bounds.top - pad) continue
      for (const entry of block.paths) {
        let grade = entry.grade
        if (thresholds) {
          const score = featureCount != null ? index.scores[start + entry.id] : index.geoScore(entry.id, entry.dab)
          if (!Number.isFinite(score) || gradeFromDab(score, index.originalThresholds) !== entry.grade) {
            throw new DabContourError('单核 DAB 与轮廓分级不匹配')
          }
          grade = gradeFromDab(score, thresholds)
        }
        if (grade !== previousGrade) ctx.strokeStyle = colors[grade]
        previousGrade = grade
        ctx.stroke(entry.path)
      }
    }
  }
}

// Run in the worker on modern browsers. The same bounded renderer can use
// a detached HTML canvas when worker-side Canvas 2D is unavailable.
export function createWsiOverlay(send, createCanvas) {
  let index
  let colors
  let closed = false
  const getBlocks = createContourCache(() => {
    if (!closed) send({ type: 'contourError' })
  })

  async function open(data) {
    colors = data.colors
    if (!data.file) {
      send({ type: 'pointError' })
      return
    }
    const nextIndex = new WsiPointIndex(data.transform)
    let lastPercent = 0
    const pointShare = data.analysisPoints && data.gradeThresholds ? 0.1 : 1
    const progress = (fraction) => {
      if (closed) throw new Error('已取消')
      const percent = Math.floor(fraction * 100)
      if (percent >= lastPercent + 2 && percent < 100) {
        send({ type: 'progress', percent })
        lastPercent = percent
      }
    }
    try {
      await readPointBatches(
        data.file,
        (features) => {
          if (closed) throw new Error('已取消')
          nextIndex.add(features)
        },
        (fraction) => progress(fraction * pointShare),
        undefined,
        (records) => {
          if (closed) throw new Error('已取消')
          nextIndex.addPacked(records)
        },
      )
      if (closed) return
      const ready = { type: 'ready', counts: nextIndex.counts }
      if (data.gradeThresholds && nextIndex.size) {
        try {
          const packed = await readDab(data, nextIndex.size,
            (fraction) => progress(pointShare + fraction * (1 - pointShare)))
          if (nextIndex.enableDab(data.gradeThresholds, packed)) ready.dabAvailable = true
        } catch (error) {
          // Supplemental measurements must never prevent browsing the original grades.
          ready.dabError = error.message?.includes('DAB') ? error.message : '无法读取单核 DAB'
        }
      }
      if (closed) return
      index = nextIndex
      send(ready)
    } catch {
      index = null
      if (!closed) send({ type: 'pointError' })
    }
  }

  async function render({ tile, files, thresholds }) {
    if (!files.length) {
      send({ type: 'tile', key: tile.key, bitmap: null })
      return
    }
    const { zoom, bounds, ratio } = tile
    const scale = 2 ** zoom
    const canvas = createCanvas(OVERLAY_SIZE * ratio)
    const ctx = canvas.getContext('2d')
    ctx.scale(ratio, ratio)
    await drawContours(ctx, getBlocks, files, bounds, scale, colors, index, thresholds)
    if (closed) return
    const bitmap = canvas.transferToImageBitmap?.() ?? canvas
    send({ type: 'tile', key: tile.key, bitmap }, [bitmap])
  }

  return {
    receive(data) {
      if (closed) return
      if (data.type === 'open') open(data)
      if (data.type === 'stats' && index) {
        const counts = data.bounds ? index.countsIn(data.bounds, data.thresholds) : index.countsFor(data.thresholds)
        send({ type: 'stats', id: data.id, counts })
      }
      if (data.type === 'tile') {
        render(data).catch((error) => {
          if (closed) return
          // Contours are decoded lazily. A late association failure must restore
          // the original slide, not leave a hole amidst regraded neighbours.
          const dabError = error instanceof DabContourError ? error.message : undefined
          send({ type: 'tile', key: data.tile.key, error: true, dabError })
        })
      }
    },
    close() { closed = true },
  }
}
