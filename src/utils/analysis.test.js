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
