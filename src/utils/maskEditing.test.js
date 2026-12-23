import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { encodeGrayscalePng } from './grayscalePng.js'
import { buildClassMaskData, makeClassMaskExport, makeClassMaskPng } from './maskEditing.js'

function rgbaMask(alphas) {
  return Uint8ClampedArray.from(alphas.flatMap((alpha) => [255, 255, 255, alpha]))
}

async function decodeGrayscalePng(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  assert.equal(blob.type, 'image/png')
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const view = new DataView(bytes.buffer)
  const compressed = []
  let width
  let height
  const types = []
  for (let offset = 8; offset < bytes.length;) {
    const length = view.getUint32(offset)
    const type = new TextDecoder().decode(bytes.subarray(offset + 4, offset + 8))
    const data = bytes.subarray(offset + 8, offset + 8 + length)
    types.push(type)
    // Independently check every PNG chunk checksum, including IHDR and IEND.
    let crc = 0xffffffff
    for (const byte of bytes.subarray(offset + 4, offset + 8 + length)) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit += 1) {
        crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
      }
    }
    assert.equal(view.getUint32(offset + 8 + length), (crc ^ 0xffffffff) >>> 0)
    if (type === 'IHDR') {
      width = view.getUint32(offset + 8)
      height = view.getUint32(offset + 12)
      assert.deepEqual([...data.subarray(8)], [8, 0, 0, 0, 0])
    } else if (type === 'IDAT') {
      compressed.push(data)
    }
    offset += length + 12
    assert.ok(offset <= bytes.length)
  }
  assert.deepEqual(types, ['IHDR', 'IDAT', 'IEND'])
  const raw = inflateSync(Buffer.concat(compressed))
  assert.equal(raw.length, (width + 1) * height)
  const pixels = []
  for (let row = 0; row < height; row += 1) {
    assert.equal(raw[row * (width + 1)], 0)
    pixels.push(...raw.subarray(row * (width + 1) + 1, (row + 1) * (width + 1)))
  }
  return { width, height, pixels }
}

test('subtype labels change only the mask foreground and do not mutate the surface', () => {
  const rgba = rgbaMask([255, 0, 255, 0, 0, 255])
  const original = rgba.slice()
  for (const [label, classId] of [['dcis', 1], ['invasive', 2]]) {
    const { pixels, metadata } = buildClassMaskData(rgba, 3, 2, label)
    assert.deepEqual([...pixels], [classId, 0, classId, 0, 0, classId])
    assert.deepEqual(metadata.pixel_counts, { 0: 3, [classId]: 3 })
    assert.equal(metadata.foreground_pixels, 3)
    assert.equal(metadata.background_pixels, 3)
    assert.equal(metadata.training_eligible, true)
    assert.equal(metadata.exclusion_reason, null)
    assert.deepEqual(metadata.warnings, [])
  }
  assert.deepEqual(rgba, original)
})

test('other stays all zero, retains source-mask counts and is excluded from subtype training', () => {
  const { pixels, metadata } = buildClassMaskData(rgbaMask([255, 0, 255, 0]), 2, 2, 'other')
  assert.deepEqual([...pixels], [0, 0, 0, 0])
  assert.deepEqual(metadata.pixel_counts, { 0: 4 })
  assert.equal(metadata.foreground_pixels, 0)
  assert.equal(metadata.background_pixels, 4)
  assert.equal(metadata.source_foreground_pixels, 2)
  assert.equal(metadata.source_background_pixels, 2)
  assert.equal(metadata.training_eligible, false)
  assert.equal(metadata.exclusion_reason, 'other_or_unlabeled')
})

test('an absent label defaults to excluded other rather than a cancer subtype', () => {
  const { pixels, metadata } = buildClassMaskData(rgbaMask([255, 0]), 2, 1)
  assert.deepEqual([...pixels], [0, 0])
  assert.equal(metadata.training_eligible, false)
})

test('empty masks cannot silently become all-zero cancer training labels', async () => {
  const rgba = rgbaMask([0, 0])
  for (const label of ['dcis', 'invasive']) {
    assert.throws(() => buildClassMaskData(rgba, 2, 1, label), /前景为空/)
    await assert.rejects(makeClassMaskExport({
      width: 2, height: 1, context: { getImageData: () => ({ data: rgba }) },
    }, label), /前景为空/)
  }
  assert.equal(buildClassMaskData(rgba, 2, 1, 'other').metadata.training_eligible, false)
})

test('fully foreground masks are preserved with a warning, not fabricated background', () => {
  const { pixels, metadata } = buildClassMaskData(rgbaMask([255, 255]), 2, 1, 'invasive')
  assert.deepEqual([...pixels], [2, 2])
  assert.equal(metadata.background_pixels, 0)
  assert.equal(metadata.training_eligible, true)
  assert.match(metadata.warnings[0], /未人为添加背景/)
})

test('mask coverage threshold matches editing without labeling transparent white pixels', () => {
  const { pixels } = buildClassMaskData(rgbaMask([0, 127, 128, 255]), 4, 1, 'dcis')
  assert.deepEqual([...pixels], [0, 0, 1, 1])
})

test('invalid mask dimensions or class names are rejected', () => {
  assert.throws(() => buildClassMaskData(rgbaMask([255]), 2, 1, 'dcis'), /尺寸/)
  assert.throws(() => buildClassMaskData([], 0, 0, 'dcis'), /尺寸/)
  assert.throws(() => buildClassMaskData(rgbaMask([255]), 1, 1, 'typo'), /未知 Mask 类别/)
})

test('single and batch export helper produces genuine grayscale PNGs with exact 0/1/2 values', async () => {
  const surface = {
    width: 3,
    height: 2,
    context: { getImageData: () => ({ data: rgbaMask([255, 0, 255, 0, 0, 255]) }) },
  }
  for (const [label, classId] of [['dcis', 1], ['invasive', 2], ['other', 0]]) {
    const { blob, metadata } = await makeClassMaskExport(surface, label)
    assert.deepEqual(await decodeGrayscalePng(blob), {
      width: 3, height: 2, pixels: [classId, 0, classId, 0, 0, classId],
    })
    assert.equal(metadata.class_id, classId)
    assert.equal(metadata.training_eligible, classId !== 0)
  }
  assert.deepEqual((await decodeGrayscalePng(await makeClassMaskPng(surface, 'dcis'))).pixels,
    [1, 0, 1, 0, 0, 1])
})

test('grayscale PNG encoding preserves full uint8 values, odd row widths and a single pixel', async () => {
  for (const [width, height, pixels] of [
    [3, 2, [0, 1, 2, 127, 254, 255]],
    [1, 1, [2]],
  ]) {
    const blob = await encodeGrayscalePng(new Uint8Array(pixels), width, height)
    assert.deepEqual(await decodeGrayscalePng(blob), { width, height, pixels })
  }
})

test('grayscale PNG encoding rejects dimension and pixel-buffer mismatches', async () => {
  for (const [pixels, width, height] of [
    [new Uint8Array(1), 0, 1],
    [new Uint8Array(1), 1.5, 1],
    [new Uint8Array(3), 2, 2],
    [[1], 1, 1],
  ]) {
    await assert.rejects(encodeGrayscalePng(pixels, width, height), /尺寸或像素数量无效/)
  }
})
