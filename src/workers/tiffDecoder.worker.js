import { fromArrayBuffer } from 'geotiff'

const MAX_PREVIEW_EDGE = 6000

function fillImageData(raster, width, height) {
  const pixelCount = width * height
  const channels = raster.length / Math.max(1, pixelCount)
  const rgba = new Uint8ClampedArray(pixelCount * 4)

  if (channels >= 4) {
    rgba.set(raster.subarray(0, pixelCount * 4))
    return rgba
  }
  if (channels >= 3) {
    for (let index = 0; index < pixelCount; index += 1) {
      const source = index * channels
      const target = index * 4
      rgba[target] = raster[source]
      rgba[target + 1] = raster[source + 1]
      rgba[target + 2] = raster[source + 2]
      rgba[target + 3] = 255
    }
    return rgba
  }
  for (let index = 0; index < pixelCount; index += 1) {
    const value = raster[index * channels]
    const target = index * 4
    rgba[target] = value
    rgba[target + 1] = value
    rgba[target + 2] = value
    rgba[target + 3] = 255
  }
  return rgba
}

function normalizeMaskRgba(rgba) {
  for (let index = 0; index < rgba.length; index += 4) {
    const value = Math.max(rgba[index], rgba[index + 1], rgba[index + 2])
    rgba[index] = 255
    rgba[index + 1] = 77
    rgba[index + 2] = 109
    rgba[index + 3] = value > 127 ? 255 : 0
  }
  return rgba
}

async function decodeWithGeoTiff(buffer, mask) {
  const tiff = await fromArrayBuffer(buffer)
  const frameCount = await tiff.getImageCount()
  let image = null
  let largestArea = -1
  for (let index = 0; index < frameCount; index += 1) {
    const candidate = await tiff.getImage(index)
    const area = candidate.getWidth() * candidate.getHeight()
    if (area > largestArea) {
      image = candidate
      largestArea = area
    }
  }
  if (!image) throw new Error('TIFF 中没有可读取的图像帧')

  const width = image.getWidth()
  const height = image.getHeight()
  const scale = Math.min(1, MAX_PREVIEW_EDGE / Math.max(width, height))
  const previewWidth = Math.max(1, Math.round(width * scale))
  const previewHeight = Math.max(1, Math.round(height * scale))
  const raster = await image.readRGB({
    interleave: true,
    width: previewWidth,
    height: previewHeight,
    resampleMethod: 'bilinear',
  })
  const rgba = fillImageData(raster, previewWidth, previewHeight)
  if (mask) normalizeMaskRgba(rgba)
  return { rgba, width, height, previewWidth, previewHeight, frameCount }
}

async function decodeWithUtif(buffer, mask) {
  const UTIFModule = await import('utif')
  const UTIF = UTIFModule.default || UTIFModule
  const ifds = UTIF.decode(buffer)
  if (!ifds?.length) throw new Error('TIFF 中没有可读取的图像帧')
  const ifd = ifds.reduce((largest, candidate) => {
    const area = (candidate.width || 0) * (candidate.height || 0)
    const largestArea = (largest.width || 0) * (largest.height || 0)
    return area > largestArea ? candidate : largest
  }, ifds[0])
  UTIF.decodeImage(buffer, ifd)
  const rgba = new Uint8ClampedArray(UTIF.toRGBA8(ifd))
  if (mask) normalizeMaskRgba(rgba)
  return {
    rgba,
    width: ifd.width,
    height: ifd.height,
    previewWidth: ifd.width,
    previewHeight: ifd.height,
    frameCount: ifds.length,
  }
}

self.onmessage = async ({ data }) => {
  try {
    let result
    try {
      result = await decodeWithGeoTiff(data.buffer, data.mask)
    } catch {
      result = await decodeWithUtif(data.buffer, data.mask)
    }
    self.postMessage(
      result,
      [result.rgba.buffer],
    )
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
