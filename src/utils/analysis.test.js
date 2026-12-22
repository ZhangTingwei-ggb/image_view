import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FILE_ROLE,
  getExtension,
  groupFiles,
} from './grouping.js'
import {
  DAB_PROP,
  applyDabToHeData,
  computeIhcAutoGrades,
} from './dabGrades.js'
import {
  getDatasetStorageKey,
  getLegacyDatasetStorageKey,
  getGroupStorageKey,
  getLegacyGroupStorageKey,
} from './annotationStore.js'
import { translateGeoJSON } from './geojson.js'
import { manualAnnotationsReducer } from './manualAnnotations.js'
import { prepareYoloWsiImport } from './yoloWsi.js'
import { MASK_LABELS } from './maskEditing.js'
import { buildMaskZip } from './maskDatasetExport.js'

function file(id, name, role) {
  return { id, name, path: `case/${name}`, role }
}

test('assigned raster masks do not remain in the unmatched file list', () => {
  const files = [
    file('he', 'case_he_tile_cx10_cy20.tif', FILE_ROLE.HE),
    file('ihc', 'case_ihc_tile_cx10_cy20.tif', FILE_ROLE.IHC),
    file('mask', 'case_mask_tile_cx10_cy20.png', FILE_ROLE.MASK),
  ]

  const result = groupFiles(files)

  assert.equal(result.groups[0].mask.id, 'mask')
  assert.equal(result.stats.matchedMask, 1)
  assert.deepEqual(result.unmatched, [])
})

test('each slice in a multi-patch case receives its own mask regardless of input order', () => {
  const result = groupFiles([
    file('he-10', 'sample_he_tile_cx10_cy20.tif', FILE_ROLE.HE),
    file('he-30', 'sample_he_tile_cx30_cy20.tif', FILE_ROLE.HE),
    file('ihc-30', 'sample_ihc_tile_cx30_cy20.tif', FILE_ROLE.IHC),
    file('ihc-10', 'sample_ihc_tile_cx10_cy20.tif', FILE_ROLE.IHC),
    file('mask-30', 'sample_he_tile_cx30_cy20_mask.png', FILE_ROLE.MASK),
    file('mask-10', 'sample_he_tile_cx10_cy20_mask.png', FILE_ROLE.MASK),
  ])

  assert.deepEqual(
    result.groups.map(({ he, ihc, mask }) => [he.id, ihc.id, mask.id]),
    [
      ['he-10', 'ihc-10', 'mask-10'],
      ['he-30', 'ihc-30', 'mask-30'],
    ],
  )
})

test('unsupported or unassigned masks remain visible as unmatched', () => {
  const result = groupFiles([
    file('he', 'case_he_tile_cx10_cy20.tif', FILE_ROLE.HE),
    file('ihc', 'case_ihc_tile_cx10_cy20.tif', FILE_ROLE.IHC),
    file('he-2', 'case_he_tile_cx30_cy40.tif', FILE_ROLE.HE),
    file('ihc-2', 'case_ihc_tile_cx30_cy40.tif', FILE_ROLE.IHC),
    file('mask', 'orphan_mask.png', FILE_ROLE.MASK),
  ])

  assert.deepEqual(result.unmatched.map(({ id }) => id), ['mask'])
})

test('JSON extensions use the same normalization as GeoJSON', () => {
  assert.equal(getExtension('annotations.JSON'), 'json')
  assert.equal(getExtension('annotations.GeoJSON'), 'geojson')
})

test('DAB grades and linked HE colors agree on the same thresholded cells', () => {
  const features = [
    { properties: { name: 'dark-cell', [DAB_PROP]: 0.03 } },
    { properties: { name: 'pale-cell', [DAB_PROP]: 0.01 } },
  ]
  const keys = ['dark-cell', 'pale-cell']
  const grades = computeIhcAutoGrades(features, keys, 0.02)
  const heData = {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { pathoalign_matched_ihc: ['dark-cell', 'pale-cell'] },
      geometry: null,
    }],
  }

  assert.deepEqual(grades, { 'dark-cell': 'strong' })
  assert.deepEqual(
    applyDabToHeData(heData, new Set(Object.keys(grades)))
      .features[0].properties.classification.color,
    [239, 68, 68],
  )
})

test('dataset persistence keys include every file identity regardless of order', () => {
  const first = {
    name: 'sample',
    files: [
      { path: 'he/a.tif', size: 20, lastModified: 10 },
      { path: 'ihc/a.tif', size: 30, lastModified: 20 },
    ],
  }
  const reordered = { ...first, files: [...first.files].reverse() }
  const different = {
    ...first,
    files: [first.files[0], { path: 'ihc/b.tif', size: 30, lastModified: 20 }],
  }

  assert.equal(getDatasetStorageKey(first), getDatasetStorageKey(reordered))
  assert.notEqual(getDatasetStorageKey(first), getDatasetStorageKey(different))
})

test('slice persistence identity includes the mask', () => {
  const base = {
    he: { name: 'he.tif' },
    ihc: { name: 'ihc.tif' },
    heGeojson: null,
    ihcGeojson: { name: 'ihc.geojson' },
  }
  assert.notEqual(
    getGroupStorageKey({ ...base, mask: { name: 'mask-a.png' } }),
    getGroupStorageKey({ ...base, mask: { name: 'mask-b.png' } }),
  )
})

test('legacy persistence keys remain addressable for migration', () => {
  const dataset = {
    name: 'sample',
    files: [
      { name: 'he.tif', path: 'he/he.tif', size: 20, lastModified: 10 },
      { name: 'ihc.tif', path: 'ihc/ihc.tif', size: 30, lastModified: 20 },
    ],
  }
  const group = {
    he: { name: 'he.tif' },
    ihc: { name: 'ihc.tif' },
    ihcGeojson: { name: 'ihc.geojson' },
    mask: { name: 'mask.png' },
  }

  assert.match(getLegacyDatasetStorageKey(dataset), /^sample::2::he\.tif$/)
  assert.equal(
    getLegacyGroupStorageKey(group),
    'he.tif|ihc.tif||ihc.geojson',
  )
})

test('registered GeoJSON shifts coordinates without changing the source', () => {
  const source = {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { label: 'kept' },
      geometry: { type: 'Point', coordinates: [12, 18, 2] },
    }],
  }

  const translated = translateGeoJSON(source, -3, 5)

  assert.deepEqual(translated.features[0].geometry.coordinates, [9, 23, 2])
  assert.deepEqual(source.features[0].geometry.coordinates, [12, 18, 2])
  assert.equal(translated.features[0].properties.label, 'kept')
})

test('Mask class labels are preserved through reducer history', () => {
  const initial = { byGroup: {}, history: {} }
  const labeled = manualAnnotationsReducer(initial, {
    type: 'mask-label',
    groupId: 'case-1',
    label: 'dcis',
  })

  assert.equal(labeled.byGroup['case-1'].maskLabel, 'dcis')
  const undone = manualAnnotationsReducer(labeled, {
    type: 'undo',
    groupId: 'case-1',
  })
  assert.equal(undone.byGroup['case-1'].maskLabel, 'other')
  const redone = manualAnnotationsReducer(undone, {
    type: 'redo',
    groupId: 'case-1',
  })
  assert.equal(redone.byGroup['case-1'].maskLabel, 'dcis')
})

test('Mask shortcuts 1/2/3 select training values 1/2/0', () => {
  assert.deepEqual(
    MASK_LABELS.map(({ shortcut, key, classId }) => [shortcut, key, classId]),
    [
      ['1', 'dcis', 1],
      ['2', 'invasive', 2],
      ['3', 'other', 0],
    ],
  )
})

test('Mask batch export writes a UTF-8 ZIP archive', async () => {
  const archive = await buildMaskZip([
    {
      name: 'mask/0001_导管原位癌_class.png',
      blob: new Blob([new Uint8Array([0, 1, 2, 3])]),
    },
  ])
  const bytes = new Uint8Array(await archive.arrayBuffer())
  const signature = (offset) =>
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)

  assert.equal(archive.type, 'application/zip')
  assert.equal(signature(0), 0x04034b50)
  assert.equal(signature(bytes.length - 22), 0x06054b50)
  assert.ok(
    new TextDecoder().decode(bytes).includes('mask/0001_导管原位癌_class.png'),
  )
})

test('IHC_YOLO WSI import resolves its streamable image and GeoJSON assets', async () => {
  const manifest = {
    format: 'pathoalign-wsi',
    version: 1,
    image: {
      file: 'wsi_pyramid.bin',
      width: 2048,
      height: 1024,
      tile_size: 256,
      max_level: 3,
      tiles: { '0/0_0.jpg': [0, 128] },
    },
    points_file: 'points.geojson',
    prediction_tiles: [
      {
        file: 'image_patch_case/ihc_geo/tile.geojson',
        origin_grid: [0, 0],
        width: 1000,
        height: 1000,
      },
    ],
  }
  const textFile = (name, text = '') => ({
    name,
    text: async () => text,
  })
  const imported = await prepareYoloWsiImport([
    {
      path: 'run/image_view_wsi.json',
      file: textFile('image_view_wsi.json', JSON.stringify(manifest)),
    },
    { path: 'run/wsi_pyramid.bin', file: textFile('wsi_pyramid.bin') },
    { path: 'run/points.geojson', file: textFile('points.geojson') },
    {
      path: 'run/image_patch_case/ihc_geo/tile.geojson',
      file: textFile('tile.geojson'),
    },
  ])

  assert.equal(imported.manifest.image.width, 2048)
  assert.equal(imported.predictionTiles.length, 1)
  assert.equal(imported.predictionTiles[0].origin_grid[0], 0)
  assert.equal(imported.archiveFile.name, 'wsi_pyramid.bin')
  assert.equal(imported.pointsFile.name, 'points.geojson')
})
