const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let remainder = value
  for (let bit = 0; bit < 8; bit += 1) {
    remainder = remainder & 1 ? 0xedb88320 ^ (remainder >>> 1) : remainder >>> 1
  }
  return remainder >>> 0
})

function pngChunk(type, data = new Uint8Array()) {
  const bytes = new Uint8Array(data.length + 12)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  bytes.set(new TextEncoder().encode(type), 4)
  bytes.set(data, 8)
  let crc = 0xffffffff
  for (let index = 4; index < bytes.length - 4; index += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
  }
  view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0)
  return bytes
}

/** Canvas PNGs are RGBA; training labels need real, lossless uint8 grayscale. */
export async function encodeGrayscalePng(pixels, width, height) {
  if (
    !Number.isInteger(width) || !Number.isInteger(height) ||
    width <= 0 || height <= 0 || width > 0x7fffffff || height > 0x7fffffff ||
    !Number.isSafeInteger(width * height) ||
    !(pixels instanceof Uint8Array) || pixels.length !== width * height
  ) {
    throw new Error('灰度 PNG 的尺寸或像素数量无效')
  }
  if (typeof CompressionStream !== 'function') {
    throw new Error('当前浏览器不支持单通道 PNG 导出，请使用新版 Chrome、Edge、Firefox 或 Safari')
  }

  // Filter type 0 preserves raw class IDs, including the low values 1 and 2.
  const scanlines = new Uint8Array((width + 1) * height)
  for (let row = 0; row < height; row += 1) {
    scanlines.set(pixels.subarray(row * width, (row + 1) * width), row * (width + 1) + 1)
  }
  const stream = new Blob([scanlines]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bit depth
  header[9] = 0 // grayscale, with no palette or alpha channel

  return new Blob([
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', compressed),
    pngChunk('IEND'),
  ], { type: 'image/png' })
}
