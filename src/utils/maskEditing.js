/**
 * Raster tumor-mask editing helpers.
 *
 * The browser keeps one binary (white / transparent) canvas per edited mask.
 * Strokes are stored as normalized image-space operations so they can be
 * replayed identically on the HE and IHC canvases, regardless of slide size.
 */

import { encodeGrayscalePng } from './grayscalePng.js'

export const MASK_LABELS = Object.freeze([
  {
    key: 'dcis',
    label: '导管原位癌区域',
    shortcut: '1',
    classId: 1,
    color: '#f0a34a',
    rgb: [240, 163, 74],
  },
  {
    key: 'invasive',
    label: '浸润性癌区域',
    shortcut: '2',
    classId: 2,
    color: '#ef476f',
    rgb: [239, 71, 111],
  },
  {
    key: 'other',
    label: '其他',
    shortcut: '3',
    classId: 0,
    color: '#58a6d8',
    rgb: [88, 166, 216],
  },
])

export function getMaskLabelMeta(label = 'other') {
  return MASK_LABELS.find((item) => item.key === label) || MASK_LABELS[2]
}

function loadImageSource(url) {
  if (typeof createImageBitmap === 'function') {
    return fetch(url)
      .then((response) => response.blob())
      .then((blob) => createImageBitmap(blob))
      .catch(() => loadHtmlImage(url))
  }
  return loadHtmlImage(url)
}

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('mask 图像加载失败'))
    image.src = url
  })
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('mask PNG 编码失败'))
    }, 'image/png')
  })
}

/** Build a binary, transparent-background canvas from the imported mask URL. */
export async function createBinaryMaskSurface(url) {
  const source = await loadImageSource(url)
  const width = source.width || source.naturalWidth
  const height = source.height || source.naturalHeight
  if (!width || !height) throw new Error('mask 尺寸无效')

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(source, 0, 0, width, height)
  if (typeof source.close === 'function') source.close()

  const pixels = context.getImageData(0, 0, width, height)
  for (let index = 0; index < pixels.data.length; index += 4) {
    const value = Math.max(
      pixels.data[index],
      pixels.data[index + 1],
      pixels.data[index + 2],
    )
    const tumor = pixels.data[index + 3] > 127 && value > 127
    pixels.data[index] = 255
    pixels.data[index + 1] = 255
    pixels.data[index + 2] = 255
    pixels.data[index + 3] = tumor ? 255 : 0
  }
  context.putImageData(pixels, 0, 0)
  return { canvas, context, width, height }
}

function drawOperation(context, op, width, height) {
  if (!op || !Array.isArray(op.points) || !op.points.length) return
  const points = op.points.map(
    ([x, y]) => [Number(x) * width, Number(y) * height],
  )
  context.save()
  context.globalCompositeOperation = op.erase ? 'destination-out' : 'source-over'
  context.fillStyle = '#ffffff'
  context.strokeStyle = '#ffffff'
  context.lineJoin = 'round'
  context.lineCap = 'round'

  if (op.kind === 'lasso' && points.length >= 3) {
    context.beginPath()
    context.moveTo(points[0][0], points[0][1])
    points.slice(1).forEach(([x, y]) => context.lineTo(x, y))
    context.closePath()
    context.fill()
  } else {
    const radius = Math.max(0.5, (Number(op.radius) || 0) * width)
    context.lineWidth = radius * 2
    if (points.length === 1) {
      context.beginPath()
      context.arc(points[0][0], points[0][1], radius, 0, Math.PI * 2)
      context.fill()
    } else {
      context.beginPath()
      context.moveTo(points[0][0], points[0][1])
      points.slice(1).forEach(([x, y]) => context.lineTo(x, y))
      context.stroke()
    }
  }
  context.restore()
}

/** Replay normalized operations in order onto a fresh binary surface. */
export function applyMaskOperations(surface, operations = []) {
  if (!surface) return surface
  operations.forEach((op) => {
    drawOperation(surface.context, op, surface.width, surface.height)
  })
  return surface
}

/** Tinted RGBA preview in the selected class color on a transparent background. */
export async function makeTintedMaskUrl(surface, label = 'other') {
  const canvas = document.createElement('canvas')
  canvas.width = surface.width
  canvas.height = surface.height
  const context = canvas.getContext('2d')
  const pixels = surface.context.getImageData(0, 0, surface.width, surface.height)
  const [red, green, blue] = getMaskLabelMeta(label).rgb
  for (let index = 0; index < pixels.data.length; index += 4) {
    if (pixels.data[index + 3] > 127) {
      pixels.data[index] = red
      pixels.data[index + 1] = green
      pixels.data[index + 2] = blue
      pixels.data[index + 3] = 255
    } else {
      pixels.data[index + 3] = 0
    }
  }
  context.putImageData(pixels, 0, 0)
  const blob = await canvasToBlob(canvas)
  canvas.width = 0
  canvas.height = 0
  return URL.createObjectURL(blob)
}

/** Assign one subtype only inside the edited mask, never to its background. */
export function buildClassMaskData(rgba, width, height, label = 'other') {
  const metadata = MASK_LABELS.find((item) => item.key === label)
  if (!metadata) throw new Error(`未知 Mask 类别：${label}`)
  if (
    !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
    !Number.isSafeInteger(width * height) || rgba?.length !== width * height * 4
  ) {
    throw new Error('Mask 尺寸或像素数量无效')
  }
  const pixels = new Uint8Array(width * height)
  let sourceForegroundPixels = 0
  for (let index = 0; index < pixels.length; index += 1) {
    if (rgba[index * 4 + 3] > 127) {
      pixels[index] = metadata.classId
      sourceForegroundPixels += 1
    }
  }
  if (metadata.classId !== 0 && sourceForegroundPixels === 0) {
    throw new Error('已选择癌类型，但 Mask 前景为空；请检查原 Mask 或涂改，不导出错误的全 0 训练标签')
  }

  const foregroundPixels = metadata.classId === 0 ? 0 : sourceForegroundPixels
  const backgroundPixels = pixels.length - foregroundPixels
  const pixelCounts = {}
  if (backgroundPixels) pixelCounts[0] = backgroundPixels
  if (foregroundPixels) pixelCounts[metadata.classId] = foregroundPixels
  return {
    pixels,
    metadata: {
      class_id: metadata.classId,
      class_name: metadata.label,
      width,
      height,
      foreground_pixels: foregroundPixels,
      background_pixels: backgroundPixels,
      source_foreground_pixels: sourceForegroundPixels,
      source_background_pixels: pixels.length - sourceForegroundPixels,
      pixel_counts: pixelCounts,
      training_eligible: foregroundPixels > 0,
      exclusion_reason: foregroundPixels > 0 ? null : 'other_or_unlabeled',
      warnings: foregroundPixels === pixels.length
        ? ['原 Mask 全为前景，导出保留原状，未人为添加背景']
        : [],
    },
  }
}

export async function makeClassMaskExport(surface, label = 'other') {
  const { data } = surface.context.getImageData(0, 0, surface.width, surface.height)
  const { pixels, metadata } = buildClassMaskData(data, surface.width, surface.height, label)
  const blob = await encodeGrayscalePng(pixels, surface.width, surface.height)
  return { blob, metadata }
}

/** Background/other = 0, DCIS foreground = 1, invasive foreground = 2. */
export async function makeClassMaskPng(surface, label = 'other') {
  const { blob } = await makeClassMaskExport(surface, label)
  return blob
}

export function downloadPngBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
