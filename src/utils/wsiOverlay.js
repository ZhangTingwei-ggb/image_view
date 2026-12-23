import { CELL_SIZE, readPointBatches, WsiPointIndex, wsiGrade } from './wsiPoints.js'

export const OVERLAY_SIZE = 384
const CONTOUR_CACHE_SIZE = 56
const PACKED_CONTOUR_MAGIC = 'PAWSCN01'
const PACKED_CONTOUR_HEADER = 16

// A prediction file can contain several thousand nuclei. Group their paths
// by spatial block and grade once, so a close-up only strokes nearby shapes.
function compileContours(features, [ox, oy]) {
  const blocks = new Map()
  for (const feature of features) {
    const geometry = feature?.geometry
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
    const grade = wsiGrade(feature?.properties)
    for (const polygon of polygons) {
      for (const ring of polygon) {
        if (!ring?.length) continue
        const key = `${Math.floor(ring[0][0] / CELL_SIZE)}:${Math.floor(ring[0][1] / CELL_SIZE)}`
        let block = blocks.get(key)
        if (!block) {
          block = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, paths: [] }
          blocks.set(key, block)
        }
        const path = block.paths[grade] ??= new Path2D()
        for (let i = 0; i < ring.length; i++) {
          const x = ox + ring[i][0] + 0.5
          const y = oy + ring[i][1] + 0.5
          block.left = Math.min(block.left, x)
          block.top = Math.min(block.top, y)
          block.right = Math.max(block.right, x)
          block.bottom = Math.max(block.bottom, y)
          if (i === 0) path.moveTo(x, y)
          else path.lineTo(x, y)
        }
        path.closePath()
      }
    }
  }
  return [...blocks.values()]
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
      const firstX = readCoordinate(offset)
      const firstY = readCoordinate(offset + coordinateWidth)
      const blockKey = `${Math.floor((ox + firstX + 0.5) / CELL_SIZE)}:${Math.floor((oy + firstY + 0.5) / CELL_SIZE)}`
      let block = blocks.get(blockKey)
      if (!block) {
        block = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, paths: [] }
        blocks.set(blockKey, block)
      }
      const path = block.paths[grade] ??= new Path2D()
      for (let point = 0; point < pointCount; point++) {
        const position = offset + point * coordinateWidth * 2
        const x = ox + readCoordinate(position) + 0.5
        const y = oy + readCoordinate(position + coordinateWidth) + 0.5
        block.left = Math.min(block.left, x)
        block.top = Math.min(block.top, y)
        block.right = Math.max(block.right, x)
        block.bottom = Math.max(block.bottom, y)
        if (point === 0) path.moveTo(x, y)
        else path.lineTo(x, y)
      }
      path.closePath()
      offset += ringBytes
    }
  }
  if (offset !== bytes.byteLength) throw new Error('核轮廓文件包含多余数据')
  return [...blocks.values()]
}

function createContourCache(onError) {
  const cache = new Map()
  return async (tile) => {
    const cacheKey = tile.offset == null
      ? tile.file
      : `${tile.file}@${tile.offset}:${tile.length}`
    let blocks = cache.get(cacheKey)
    if (!blocks) {
      try {
        if (tile.offset == null) {
          const collection = JSON.parse(await tile.fileObject.text())
          blocks = compileContours(collection.features, tile.origin_grid)
        } else {
          const bytes = await tile.fileObject.slice(
            tile.offset, tile.offset + tile.length,
          ).arrayBuffer()
          blocks = compilePackedContours(bytes, tile.origin_grid)
        }
      } catch {
        blocks = []
        onError()
      }
    }
    cache.delete(cacheKey)
    cache.set(cacheKey, blocks)
    if (cache.size > CONTOUR_CACHE_SIZE) cache.delete(cache.keys().next().value)
    return blocks
  }
}

async function drawContours(ctx, getBlocks, tiles, bounds, scale, colors) {
  const pad = 1 / scale
  ctx.scale(scale, scale)
  ctx.translate(-bounds.left, -bounds.top)
  ctx.lineWidth = 1.1 / scale
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 0.95
  for (const tile of tiles) {
    const blocks = await getBlocks(tile)
    for (const block of blocks) {
      if (block.left > bounds.right + pad || block.right < bounds.left - pad ||
        block.top > bounds.bottom + pad || block.bottom < bounds.top - pad) continue
      block.paths.forEach((path, grade) => {
        ctx.strokeStyle = colors[grade]
        ctx.stroke(path)
      })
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
    try {
      await readPointBatches(
        data.file,
        (features) => {
          if (closed) throw new Error('已取消')
          nextIndex.add(features)
        },
        (fraction) => {
          const percent = Math.floor(fraction * 100)
          if (!closed && percent >= lastPercent + 2 && percent < 100) {
            send({ type: 'progress', percent })
            lastPercent = percent
          }
        },
        undefined,
        (records) => {
          if (closed) throw new Error('已取消')
          nextIndex.addPacked(records)
        },
      )
      if (closed) return
      index = nextIndex
      send({ type: 'ready', counts: index.counts })
    } catch {
      index = null
      if (!closed) send({ type: 'pointError' })
    }
  }

  async function render({ tile, files }) {
    if (!files.length) {
      send({ type: 'tile', key: tile.key, bitmap: null })
      return
    }
    const { zoom, bounds, ratio } = tile
    const scale = 2 ** zoom
    const canvas = createCanvas(OVERLAY_SIZE * ratio)
    const ctx = canvas.getContext('2d')
    ctx.scale(ratio, ratio)
    await drawContours(ctx, getBlocks, files, bounds, scale, colors)
    if (closed) return
    const bitmap = canvas.transferToImageBitmap?.() ?? canvas
    send({ type: 'tile', key: tile.key, bitmap }, [bitmap])
  }

  return {
    receive(data) {
      if (closed) return
      if (data.type === 'open') open(data)
      if (data.type === 'stats' && index) {
        send({ type: 'stats', id: data.id, counts: index.countsIn(data.bounds) })
      }
      if (data.type === 'tile') {
        render(data).catch(() => {
          if (!closed) send({ type: 'tile', key: data.tile.key, error: true })
        })
      }
    },
    close() { closed = true },
  }
}
