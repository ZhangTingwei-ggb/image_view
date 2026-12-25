import { DAB_THRESHOLD_MAX, DAB_THRESHOLD_STEP } from './dabGrades.js'

export function validWsiThresholds(values) {
  return Array.isArray(values) && values.length === 3 && values.every(Number.isFinite) &&
    values[0] >= 0 && values[0] < values[1] && values[1] < values[2]
}

// Same boundary rule as IHC_YOLO's bisect_right: equality moves up a grade.
export function gradeFromDab(value, thresholds) {
  return value < thresholds[0] ? 0 : value < thresholds[1] ? 1 : value < thresholds[2] ? 2 : 3
}

export function wsiDabValue(properties) {
  const value = properties?.measurements?.DAB ?? properties?.pathoalign_dab ?? properties?.dab_mean_rgb2hed
  const score = typeof value === 'string' && value.trim() ? Number(value) : value
  return Number.isFinite(score) && score >= 0 ? score : null
}

// The v1 exporter names points "42" and the corresponding polygon "nucleus-42".
// The polygon's pathoalign_dab is rounded, so prefer the original point measurement.
export function wsiNucleusId(properties) {
  const match = /^(?:nucleus-)?(\d+)$/.exec(properties?.name)
  const id = match && Number(match[1])
  return Number.isSafeInteger(id) ? id : null
}

export function wsiThresholdMax(defaults) {
  return Math.max(DAB_THRESHOLD_MAX, Math.ceil((defaults[2] + DAB_THRESHOLD_STEP) * 100) / 100)
}

// Move only the selected cutoff, preserving the other calibrated values at full precision.
export function moveWsiThreshold(values, index, value, max) {
  const scale = 1 / DAB_THRESHOLD_STEP
  const minTick = index === 0 ? 0 : Math.floor(values[index - 1] * scale) + 1
  const maxTick = index === 2 ? Math.round(max * scale) : Math.ceil(values[index + 1] * scale) - 1
  if (minTick > maxTick || !Number.isFinite(value)) return values
  const tick = Math.min(maxTick, Math.max(minTick, Math.round(value * scale)))
  const next = values.slice()
  next[index] = tick / scale
  // A calibrated cutoff may sit between the neighbouring tick and the next
  // selectable one. Clamping must not move it against the requested direction.
  const moved = Math.sign(next[index] - values[index])
  return moved && moved === Math.sign(value - values[index]) && validWsiThresholds(next) ? next : values
}

// PAWSDAB1: 16-byte header, one little-endian float64 per point in points.bin
// order, then a uint32 start per manifest prediction tile and a final end offset.
export async function readPackedDab(file, count, tileCount) {
  const expected = 16 + count * 8 + (tileCount + 1) * 4
  if (file.size !== expected) throw new Error('DAB 文件大小与核坐标或轮廓不一致')
  const buffer = await file.arrayBuffer()
  const view = new DataView(buffer)
  if (new TextDecoder().decode(new Uint8Array(buffer, 0, 8)) !== 'PAWSDAB1' ||
      view.getUint32(8, true) !== count || view.getUint32(12, true) !== tileCount) {
    throw new Error('DAB 文件头与推理结果不一致')
  }
  const starts = new Uint32Array(tileCount + 1)
  for (let i = 0; i <= tileCount; ++i) {
    starts[i] = view.getUint32(16 + count * 8 + i * 4, true)
    if (i && starts[i] <= starts[i - 1]) throw new Error('DAB 图块索引无效')
  }
  if (starts[0] !== 0 || starts[tileCount] !== count) throw new Error('DAB 核数量不一致')
  const values = new Float64Array(count)
  for (let i = 0; i < count; ++i) values[i] = view.getFloat64(16 + i * 8, true)
  return { values, starts }
}
