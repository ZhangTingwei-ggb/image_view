import { CELL_SIZE, readPointBatches, WsiPointIndex, wsiGrade } from './wsiPoints.js'

export const OVERLAY_SIZE = 384
const CONTOUR_CACHE_SIZE = 56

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

function createContourCache(onError) {
  const cache = new Map()
  return async (tile) => {
    let blocks = cache.get(tile.file)
    if (!blocks) {
      try {
        const collection = JSON.parse(await tile.fileObject.text())
        blocks = compileContours(collection.features, tile.origin_grid)
      } catch {
        blocks = []
        onError()
      }
    }
    cache.delete(tile.file)
    cache.set(tile.file, blocks)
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
      await readPointBatches(data.file, (features) => {
        if (closed) throw new Error('已取消')
        nextIndex.add(features)
      }, (fraction) => {
        const percent = Math.floor(fraction * 100)
        if (!closed && percent >= lastPercent + 2 && percent < 100) {
          send({ type: 'progress', percent })
          lastPercent = percent
        }
      })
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
