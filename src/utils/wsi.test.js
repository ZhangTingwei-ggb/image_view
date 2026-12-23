import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GRADE_COLORS, GRADE_ORDER, applyGradesToFeatureCollection, gradePathStyle,
} from './annotations.js'
import { prepareYoloWsiImport } from './yoloWsi.js'
import { readPointBatches, WsiPointIndex, wsiGrade } from './wsiPoints.js'
import { createWsiOverlay } from './wsiOverlay.js'
import { createWsiRenderer } from './wsiRenderer.js'
import {
  createTileCache, drawTiles, overlappingContours, readImageTile, visibleTiles,
} from './wsiTiles.js'

const point = (x, y, grade) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [x, y] },
  properties: { measurements: { grade } },
})
const collection = (features) => ({ type: 'FeatureCollection', features })
const transform = { originX: 0, originY: 0, scaleX: 1, scaleY: 1, width: 512, height: 512 }
const bounds = { left: 0, top: 0, right: 256, bottom: 256 }
function packedPoints(records) {
  const bytes = new Uint8Array(12 + records.length * 9)
  bytes.set(new TextEncoder().encode('PAWSPT01'))
  const view = new DataView(bytes.buffer)
  view.setUint32(8, records.length, true)
  records.forEach(([x, y, grade], index) => {
    const offset = 12 + index * 9
    view.setUint32(offset, x, true)
    view.setUint32(offset + 4, y, true)
    view.setUint8(offset + 8, grade)
  })
  return bytes
}
function packedContourTile(features, coordinateWidth = 2) {
  const ringCount = features.reduce((sum, feature) => sum + feature.rings.length, 0)
  const pointCount = features.reduce((sum, feature) =>
    sum + feature.rings.reduce((rings, ring) => rings + ring.length, 0), 0)
  const bytes = new Uint8Array(16 + features.length * 3 + ringCount * 4 + pointCount * coordinateWidth * 2)
  bytes.set(new TextEncoder().encode('PAWSCN01'))
  const view = new DataView(bytes.buffer)
  view.setUint32(8, features.length, true)
  view.setUint8(12, coordinateWidth)
  let offset = 16
  for (const feature of features) {
    view.setUint8(offset, feature.grade)
    view.setUint16(offset + 1, feature.rings.length, true)
    offset += 3
    for (const ring of feature.rings) {
      view.setUint32(offset, ring.length, true)
      offset += 4
      for (const [x, y] of ring) {
        if (coordinateWidth === 2) {
          view.setUint16(offset, x, true)
          view.setUint16(offset + 2, y, true)
        } else {
          view.setUint32(offset, x, true)
          view.setUint32(offset + 4, y, true)
        }
        offset += coordinateWidth * 2
      }
    }
  }
  return bytes
}

test('WSI and PATCH use the same four colors without changing grade keys', () => {
  assert.deepEqual(GRADE_COLORS, ['#3b82f6', '#a78bfa', '#ffa100', '#ef4444'])
  const source = collection(GRADE_ORDER.map((_, i) => point(50, 50, i)))
  const grades = Object.fromEntries(GRADE_ORDER.map((key, i) => [`feature-${i}`, key]))
  const result = applyGradesToFeatureCollection(source, { grades })
  for (const [i, key] of GRADE_ORDER.entries()) {
    const properties = result.features[i].properties
    assert.equal(gradePathStyle(key).color, GRADE_COLORS[i])
    assert.equal(properties.ihc_grade, key)
    assert.equal(properties.ihc_grade_color, GRADE_COLORS[i])
    assert.equal(wsiGrade(properties), i)
    assert.equal(wsiGrade({ grade: String(i) }), i)
    assert.equal(wsiGrade({ classification: { name: `DAB ${i}+` } }), i)
    assert.equal(source.features[i].properties.ihc_grade, undefined)
  }
})

const manifest = {
  format: 'pathoalign-wsi', version: 1, slide_name: 'slide.tif', stain: 'ER',
  grid_origin_level0: [811, 702], whole_slide_processed: false,
  level0_mpp: [0.25, 0.26], target_mpp: 0.5,
  image: {
    width: 512, height: 512, tile_size: 256, max_level: 1,
    file: 'image.bin', tiles: { '0/0_0.jpg': [0, 100] },
  },
  points_file: 'points.geojson',
  prediction_tiles: [{ file: 'missing.geojson', origin_grid: [0, 0], width: 500, height: 500 }],
}
const summary = {
  mode: 'wsi', wsi: 'folder\\slide.tif', stain: 'ER', whole_slide_processed: false,
  grid: { x: 811, y: 702, nx: 512, ny: 512, width: 1023, height: 985 },
  grade_0: 10, grade_1: 4, grade_2: 3, grade_3: 1, nuclei: 18,
}
function importSlide(report, config = manifest) {
  const asset = (name, text) => ({ path: `run/${name}`, file: { name, text: async () => text } })
  return prepareYoloWsiImport([
    asset('image_view_wsi.json', JSON.stringify(config)), asset('image.bin'),
    ...(report ? [asset('summary.json', JSON.stringify(report))] : []),
  ])
}

test('ROI import uses the rounded grid for exact center coordinates, even without contour files', async () => {
  const slide = await importSlide(summary)
  assert.deepEqual(slide.summaryCounts, [10, 4, 3, 1])
  assert.equal(slide.missingContours, 1)
  assert.equal(slide.pointsFile, null)
  const index = new WsiPointIndex(slide.pointTransform)
  const grid = summary.grid
  index.add([point(grid.x + 301.5 * grid.width / 512, grid.y + 488.5 * grid.height / 512, 2)])
  const field = { left: 301.5, top: 488.5, right: 302, bottom: 489 }
  assert.deepEqual(index.countsIn(field), [0, 0, 1, 0])
  assert.deepEqual(index.countsIn({ ...field, left: 0, right: 301.5 }), [0, 0, 0, 0])
})

test('version 2 WSI manifests resolve the compact point file and PathoAlign contour paths', async () => {
  const compact = new Blob([packedPoints([[7, 11, 2]])])
  const contour = new Blob(['archive-contours'])
  const config = {
    ...manifest,
    version: 2,
    points_file: 'points.bin',
    points_format: 'pathoalign-packed-v1',
    prediction_tiles: [{
      file: 'contours.bin', offset: 3, length: 8, origin_grid: [0, 0], width: 500, height: 500,
    }],
  }
  const slide = await prepareYoloWsiImport([
    { path: 'run/image_view_wsi.json', file: { name: 'image_view_wsi.json', text: async () => JSON.stringify(config) } },
    { path: 'run/image.bin', file: new Blob(['image']) },
    { path: 'run/points.bin', file: compact },
    { path: 'run/contours.bin', file: contour },
  ])
  assert.equal(slide.pointsFile, compact)
  assert.equal(slide.predictionTiles.length, 1)
  assert.equal(slide.predictionTiles[0].fileObject, contour)
  assert.equal(slide.predictionTiles[0].offset, 3)
  assert.equal(slide.predictionTiles[0].length, 8)
})

test('stale summaries and impossible counts are ignored; missing summary falls back to MPP', async () => {
  for (const override of [
    { stain: 'PR' }, { whole_slide_processed: true }, { mode: 'patch' },
    { wsi: '/other/file.tif' }, { grid: { ...summary.grid, x: 0 } },
    { grade_1: -1, grade_2: 8 }, { nuclei: 17 }, { grade_1: '4' },
  ]) {
    assert.equal((await importSlide({ ...summary, ...override })).summaryCounts, null)
  }
  const slide = await importSlide(null)
  assert.equal(slide.summaryCounts, null)
  assert.equal(slide.pointTransform.scaleX, 0.5)
  assert.equal(slide.pointTransform.scaleY, 0.52)
  await assert.rejects(importSlide(null, { ...manifest, level0_mpp: [0, 0] }), /像素尺寸/)
  await assert.rejects(importSlide(null, {
    ...manifest, image: { ...manifest.image, tile_size: 0 },
  }), /金字塔尺寸/)
  await assert.rejects(importSlide(null, {
    ...manifest, image: { ...manifest.image, file: 'missing.bin' },
  }), /missing.bin/)
})

test('streaming GeoJSON handles split UTF-8, escapes, nested arrays and exporter line breaks', async () => {
  const features = Array.from({ length: 14 }, (_, i) => point(i, 20, i % 4))
  features[3].properties.name = '核, \\" } , [ 带换行\n'
  const data = collection(features)
  const lines = features.map((feature) => JSON.stringify(feature)).join(',\n')
  for (const text of [
    JSON.stringify(data), JSON.stringify(data, null, 2),
    `{"type":"FeatureCollection","features":[\n${lines}\n]}\n`,
  ]) {
    for (const size of [13, 251, 1024]) {
      const batches = []
      const progress = []
      await readPointBatches(new Blob([text]), (rows) => batches.push(rows),
        (p) => progress.push(p), size)
      assert.ok(batches.length > 1)
      assert.deepEqual(batches.flat(), features)
      assert.equal(progress.at(-1), 1)
    }
  }
})

test('packed point files stream in record-aligned chunks and match GeoJSON viewport counts', async () => {
  const records = [
    [0, 0, 0], [127, 128, 1], [255, 255, 2], [256, 384, 3], [511, 511, 1],
  ]
  const bytes = packedPoints(records)
  const batches = []
  const progress = []
  await readPointBatches(
    new Blob([bytes]), () => assert.fail('packed points must not parse as GeoJSON'),
    (value) => progress.push(value), 18,
    (batch) => batches.push(Array.from(batch)),
  )
  assert.equal(batches.length, 3)
  assert.deepEqual(batches.flatMap((batch) => {
    const values = []
    for (let offset = 0; offset < batch.length; offset += 9) {
      const view = new DataView(new Uint8Array(batch).buffer)
      values.push([view.getUint32(offset, true), view.getUint32(offset + 4, true), view.getUint8(offset + 8)])
    }
    return values
  }), records)
  assert.equal(progress.at(-1), 1)

  const geo = new WsiPointIndex(transform)
  const packed = new WsiPointIndex(transform)
  geo.add(records.map(([x, y, grade]) => point(x + 0.5, y + 0.5, grade)))
  for (const batch of batches) packed.addPacked(new Uint8Array(batch))
  assert.deepEqual(packed.counts, geo.counts)
  for (const viewport of [
    { left: 0, top: 0, right: 256, bottom: 256 },
    { left: 120, top: 120, right: 400, bottom: 430 },
    { left: 256, top: 256, right: 512, bottom: 512 },
  ]) {
    assert.deepEqual(packed.countsIn(viewport), geo.countsIn(viewport))
  }
})

test('packed point files reject truncated payloads and invalid grade values', async () => {
  const truncated = packedPoints([[1, 2, 3]]).slice(0, -1)
  await assert.rejects(readPointBatches(new Blob([truncated]), () => {}, null, 18, () => {}), /大小无效/)
  const invalidGrade = packedPoints([[1, 2, 4]])
  const index = new WsiPointIndex(transform)
  await assert.rejects(
    readPointBatches(new Blob([invalidGrade]), () => {}, null, 18, (batch) => index.addPacked(batch)),
    /分级值无效/,
  )
})

test('empty collections work; corrupt, incomplete and non-collection inputs fail', async () => {
  const rows = []
  await readPointBatches(new Blob([JSON.stringify(collection([]))]), (batch) => rows.push(...batch))
  assert.deepEqual(rows, [])
  for (const text of [
    '', '{}', 'not json', '{"type":"FeatureCollection","features":[{},',
    '{"type":"FeatureCollection","features":[{},\n]}',
    '{"type":"Feature","features":[]}',
  ]) {
    await assert.rejects(readPointBatches(new Blob([text]), () => {}, null, 2))
  }
})

test('viewport totals match a direct half-open center count across index cell boundaries', () => {
  const index = new WsiPointIndex(transform)
  const features = Array.from({ length: 1600 }, (_, i) =>
    point((i * 17) % 512, (i * 47) % 512, i % 4))
  index.add(features.slice(0, 533))
  index.add(features.slice(533))
  index.add([point(-1, 0, 2), point(0, 512, 3), point(null, 0, 1), null])
  assert.deepEqual(index.counts, [400, 400, 400, 400])
  for (const [left, top, right, bottom] of [
    [-50, -50, 555, 555], [0, 128, 512, 256], [128, 128, 256, 256],
    [15, 70.75, 456.5, 300], [256, 384, 200, 300], [520, -10, 700, 600],
    [128, 0, 128, 512], [0, 0, 1, 1],
  ]) {
    const counts = [0, 0, 0, 0]
    for (const f of features) {
      const [x, y] = f.geometry.coordinates
      if (x >= left && x < right && y >= top && y < bottom) counts[f.properties.measurements.grade]++
    }
    assert.deepEqual(index.countsIn({ left, top, right, bottom }), counts)
  }
})

test('a viewport change drops queued reads, protects visible tiles and releases late bitmaps', () => {
  const loads = []
  const released = []
  let updates = 0
  const cache = createTileCache({
    limit: 4, concurrency: 1, load: (tile) => loads.push(tile.key), onChange: () => updates++,
  })
  const finish = (key) => cache.finish(key, { close: () => released.push(key) })
  cache.update([{ key: 'old' }, { key: 'obsolete' }])
  cache.update([{ key: 'new', ratio: 2 }, { key: 'new', ratio: 2 }])
  finish('old')
  assert.deepEqual(loads, ['old', 'new'])
  assert.equal(updates, 0)
  finish('new')
  assert.deepEqual(released, ['old'])
  assert.equal(updates, 1)
  assert.equal(cache.pending(), false)
  cache.update([{ key: 'new', ratio: 2 }, { key: 'visible' }])
  finish('visible')
  assert.ok(cache.get('new'))
  cache.update([{ key: 'visible' }, { key: 'late' }])
  assert.deepEqual(released, ['old', 'new'])
  assert.equal(cache.pending(), true)
  cache.close()
  finish('late')
  assert.deepEqual(released, ['old', 'new', 'visible', 'late'])
  assert.equal(cache.pending(), false)
})

test('visible tiles prioritize center, project parent quadrants and meet at fractional zoom', () => {
  const tiles = visibleTiles({ ...bounds, right: 768, bottom: 768 }, 'image', 0, 256)
  assert.equal(tiles.length, 9)
  assert.deepEqual([tiles[0].x, tiles[0].y], [1, 1])
  assert.deepEqual(visibleTiles({ ...bounds, left: 270 }, 'image', 0, 256), [])
  const [parent] = visibleTiles(bounds, 'image', -1, 256)
  const bitmap = { width: 256, height: 256 }
  const calls = []
  drawTiles({ drawImage: (...args) => calls.push(args) }, new Map([[parent.key, bitmap]]),
    tiles, { x: 18.5, y: 3, scale: 2 ** -0.25, ratio: 1.5 }, -1)
  assert.equal(calls.length, 4)
  assert.deepEqual(calls[0].slice(1, 5), [128, 128, 128, 128])
  const left = calls.find(([, sx, sy]) => sx === 0 && sy === 128)
  assert.equal(left[5] + left[7], calls[0][5])
  const prediction = { origin_grid: [256, 0], width: 512, height: 512 }
  assert.deepEqual(overlappingContours([prediction], bounds, 0), [prediction])
  assert.deepEqual(overlappingContours([prediction], { ...bounds, right: 250 }, 0), [])
  assert.deepEqual(overlappingContours([prediction], { ...bounds, right: 250 }, -3), [prediction])
})

test('missing or out-of-range pyramid entries fail before decoding', async () => {
  const [tile] = visibleTiles(bounds, 'image', -1, 256)
  await assert.rejects(readImageTile(new Blob(['short']), manifest.image, tile), /越界/)
  await assert.rejects(readImageTile(new Blob(), manifest.image, { ...tile, x: 1 }), /缺失/)
})

test('contour cache evicts complete file names beyond 48 files and reuses recent paths', async () => {
  const reads = []
  const files = Array.from({ length: 65 }, (_, i) => ({
    file: `ihc_geo/file-${i}.geojson`, origin_grid: [0, 0],
    fileObject: { text: async () => {
      reads.push(i)
      return JSON.stringify(collection([]))
    } },
  }))
  const [tile] = visibleTiles(bounds, 'contours', 0, 384)
  const ctx = { scale() {}, translate() {} }
  let resolve
  const overlay = createWsiOverlay((message) => resolve(message), () => ({ getContext: () => ctx }))
  const render = async (files) => {
    const done = new Promise((r) => { resolve = r })
    overlay.receive({ type: 'tile', tile, files })
    assert.equal((await done).type, 'tile')
  }
  await render(files)
  await render([files.at(-1), files[0]])
  assert.equal(reads.length, 66)
  assert.equal(reads.at(-1), 0)
  overlay.close()
})

test('packed contour archive reads indexed ranges independently in the overlay worker', async (t) => {
  const first = packedContourTile([{ grade: 1, rings: [[[10, 10], [40, 10], [40, 40], [10, 40]]] }])
  const second = packedContourTile(
    [{ grade: 3, rings: [[[70, 70], [100, 70], [100, 100], [70, 100]]] }], 4,
  )
  const archive = new Blob([first, second])
  const tileFiles = [
    { file: 'contours.bin', offset: 0, length: first.length, origin_grid: [0, 0], fileObject: archive },
    { file: 'contours.bin', offset: first.length, length: second.length, origin_grid: [0, 0], fileObject: archive },
  ]
  const originalPath2D = globalThis.Path2D
  globalThis.Path2D = class {
    moveTo() {}
    lineTo() {}
    closePath() {}
  }
  t.after(() => {
    if (originalPath2D) globalThis.Path2D = originalPath2D
    else delete globalThis.Path2D
  })
  const strokes = []
  const ctx = { scale() {}, translate() {}, stroke() { strokes.push(this.strokeStyle) } }
  let resolveRender
  const overlay = createWsiOverlay((message) => {
    if (message.type === 'tile') resolveRender(message)
  }, () => ({ getContext: () => ctx }))
  overlay.receive({ type: 'open', file: null, transform, colors: GRADE_COLORS })
  for (const [index, contour] of tileFiles.entries()) {
    let resolve
    const rendered = new Promise((done) => { resolve = done })
    resolveRender = resolve
    overlay.receive({
      type: 'tile',
      tile: { key: `packed-${index}`, zoom: 0, ratio: 1, bounds: { left: 0, top: 0, right: 128, bottom: 128 } },
      files: [contour],
    })
    const result = await rendered
    assert.equal(result.error, undefined)
  }
  assert.deepEqual(strokes, [GRADE_COLORS[1], GRADE_COLORS[3]])
  overlay.close()
})

test('worker publishes only complete statistics and stops sending after close', async () => {
  const messages = []
  let ready
  const loaded = new Promise((resolve) => { ready = resolve })
  const overlay = createWsiOverlay((message) => {
    messages.push(message)
    if (message.type === 'ready') ready()
  }, () => assert.fail('statistics must not render any overlay'))
  const file = new Blob([JSON.stringify(collection([point(100, 10, 1), point(256, 10, 3)]))])
  overlay.receive({ type: 'open', file, transform, colors: GRADE_COLORS })
  overlay.receive({ type: 'stats', bounds, id: 1 })
  await loaded
  overlay.receive({ type: 'stats', bounds, id: 2 })
  overlay.close()
  overlay.receive({ type: 'stats', bounds, id: 3 })
  assert.deepEqual(messages, [
    { type: 'ready', counts: [0, 1, 0, 1] },
    { type: 'stats', id: 2, counts: [0, 1, 0, 0] },
  ])
})

test('low zoom draws only the image, and zooming back out cancels waiting contour jobs', async (t) => {
  const posts = []
  let worker
  let frame
  let zoom = -2
  const listeners = new Map()
  const canvas = { getContext: () => ({
    clearRect() {}, save() {}, beginPath() {}, rect() {}, clip() {}, drawImage() {}, restore() {},
  }) }
  const map = {
    getSize: () => ({ x: 400, y: 400 }),
    getZoom: () => zoom,
    containerPointToLatLng: () => ({ lng: 0, lat: 512 }),
    on: (events, fn) => listeners.set(events, fn),
    off: (events) => listeners.delete(events),
  }
  const mocks = {
    window: { devicePixelRatio: 1 },
    Worker: class {
      constructor() { worker = this }
      postMessage(message) { posts.push(message) }
      terminate() { this.closed = true }
    },
    OffscreenCanvas: class {},
    createImageBitmap: async () => ({ width: 256, height: 256 }),
    requestAnimationFrame: (fn) => { frame = fn; return 1 },
    cancelAnimationFrame: () => { frame = null },
  }
  for (const [key, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    globalThis[key] = value
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }
  const slide = await importSlide(summary)
  slide.archiveFile = new Blob([new Uint8Array(100)])
  slide.predictionTiles = manifest.prediction_tiles
  for (const path of ['1/0_0.jpg', '1/0_1.jpg', '1/1_0.jpg', '1/1_1.jpg']) {
    slide.manifest.image.tiles[path] = [0, 100]
  }
  const renderer = createWsiRenderer(map, canvas, slide, () => {})
  frame()
  worker.onmessage({ data: { type: 'ready', counts: [10, 4, 3, 1] } })
  assert.deepEqual(posts.map((m) => m.type), ['open'])
  zoom = -0.5
  listeners.get('move resize')()
  frame()
  assert.equal(posts.length, 2)
  assert.equal(posts[1].tile.kind, 'contours')
  assert.equal(posts[1].files.length, 1)
  zoom = -4
  listeners.get('zoom')()
  frame()
  worker.onmessage({ data: { type: 'tile', key: posts[1].tile.key, bitmap: null } })
  assert.equal(posts.length, 2)
  renderer.destroy()
  assert.equal(worker.closed, true)
  assert.equal(listeners.size, 0)
  assert.equal(frame, null)
})
