// Keep the visible tiles, plus a bounded LRU for returning to nearby views.
// Every viewport replaces the waiting queue. Already running reads can finish,
// but fast zooms never build up a backlog of obsolete work.
export function createTileCache({ limit, concurrency, load, onChange }) {
  const cache = new Map()
  const active = new Map()
  // Budget in equivalent 1x tiles. A 2x overlay occupies four slots, even
  // when the device pixel ratio changes while the viewer is open.
  let used = 0
  let needed = new Set()
  let queue = []
  let closed = false

  function trim() {
    if (used <= limit) return
    for (const [key, { bitmap, cost }] of cache) {
      if (needed.has(key)) continue
      bitmap?.close?.()
      cache.delete(key)
      used -= cost
      if (used <= limit) break
    }
  }

  function finish(key, bitmap) {
    if (closed || !active.has(key)) {
      bitmap?.close?.()
      return
    }
    const cost = active.get(key)
    used += cost
    active.delete(key)
    cache.set(key, { bitmap, cost })
    trim()
    if (needed.has(key)) onChange()
    pump()
  }

  function pump() {
    while (!closed && queue.length && active.size < concurrency) {
      const tile = queue.shift()
      active.set(tile.key, (tile.ratio ?? 1) ** 2)
      load(tile, finish)
    }
  }

  return {
    update(tiles) {
      needed = new Set()
      queue = []
      for (const tile of tiles) {
        if (needed.has(tile.key)) continue
        needed.add(tile.key)
        if (cache.has(tile.key)) {
          const entry = cache.get(tile.key)
          cache.delete(tile.key)
          cache.set(tile.key, entry)
        } else if (!active.has(tile.key)) {
          queue.push(tile)
        }
      }
      trim()
      pump()
    },
    get(key) { return cache.get(key)?.bitmap },
    finish,
    pending() {
      if (queue.length) return true
      for (const key of active.keys()) if (needed.has(key)) return true
      return false
    },
    close() {
      closed = true
      for (const { bitmap } of cache.values()) bitmap?.close?.()
      cache.clear()
      active.clear()
      needed.clear()
      queue = []
    },
  }
}

export function getSlideView(map, image) {
  const size = map.getSize()
  const corner = map.containerPointToLatLng([0, 0])
  const zoom = map.getZoom()
  const scale = 2 ** zoom
  const x = corner.lng
  const y = image.height - corner.lat
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  return {
    zoom, scale, ratio, x, y,
    width: Math.round(size.x * ratio),
    height: Math.round(size.y * ratio),
    bounds: {
      left: Math.max(0, x), top: Math.max(0, y),
      right: Math.min(image.width, x + size.x / scale),
      bottom: Math.min(image.height, y + size.y / scale),
    },
  }
}

function tileKey(kind, zoom, x, y, ratio) {
  return `${kind}/${zoom}/${x}_${y}@${ratio}`
}

export function visibleTiles(bounds, kind, zoom, size, ratio = 1) {
  if (bounds.left >= bounds.right || bounds.top >= bounds.bottom) return []
  const span = size * 2 ** -zoom
  const result = []
  const cx = (bounds.left + bounds.right) / (2 * span) - 0.5
  const cy = (bounds.top + bounds.bottom) / (2 * span) - 0.5
  const endX = Math.ceil(bounds.right / span)
  const endY = Math.ceil(bounds.bottom / span)
  for (let y = Math.floor(bounds.top / span); y < endY; ++y) {
    for (let x = Math.floor(bounds.left / span); x < endX; ++x) {
      result.push({
        key: tileKey(kind, zoom, x, y, ratio),
        x, y, kind, zoom, ratio,
        distance: (x - cx) ** 2 + (y - cy) ** 2,
        bounds: {
          left: x * span, top: y * span,
          right: (x + 1) * span, bottom: (y + 1) * span,
        },
      })
    }
  }
  return result.sort((a, b) => a.distance - b.distance)
}

export function overlappingContours(tiles, bounds, zoom) {
  const padding = 2 ** -zoom
  return tiles.filter(({ origin_grid: [x, y], width, height }) =>
    x < bounds.right + padding && x + width > bounds.left - padding &&
    y < bounds.bottom + padding && y + height > bounds.top - padding)
}

export async function readImageTile(archive, image, tile) {
  const location = image.tiles[`${image.max_level + tile.zoom}/${tile.x}_${tile.y}.jpg`]
  const [offset, length] = Array.isArray(location) ? location : []
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) ||
    length <= 0 || offset + length > archive.size) {
    throw new Error('WSI 图块索引缺失或越界')
  }
  const jpeg = archive.slice(offset, offset + length, 'image/jpeg')
  if (typeof createImageBitmap === 'function') return createImageBitmap(jpeg)
  const img = new Image()
  const url = URL.createObjectURL(jpeg)
  try {
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Use the nearest available parent while a sharper tile is decoding. Project
// each edge once in device pixels so fractional zoom doesn't open hairline gaps.
export function drawTiles(ctx, cache, tiles, view, minZoom) {
  const scale = view.scale * view.ratio
  for (const { key, x, y, zoom, bounds, kind, ratio } of tiles) {
    let bitmap = cache.get(key)
    let factor = 1
    for (let z = zoom - 1; !bitmap && z >= minZoom; z--) {
      factor *= 2
      bitmap = cache.get(tileKey(kind, z, Math.floor(x / factor), Math.floor(y / factor), ratio))
    }
    if (!bitmap) continue
    const left = Math.round((bounds.left - view.x) * scale)
    const top = Math.round((bounds.top - view.y) * scale)
    const right = Math.round((bounds.right - view.x) * scale)
    const bottom = Math.round((bounds.bottom - view.y) * scale)
    const sw = bitmap.width / factor
    const sh = bitmap.height / factor
    ctx.drawImage(bitmap, (x % factor) * sw, (y % factor) * sh, sw, sh,
      left, top, right - left, bottom - top)
  }
}
