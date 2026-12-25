import { gradeFromDab, wsiDabValue, wsiNucleusId } from './wsiDab.js'

export const CELL_SIZE = 128
const CHUNK_BYTES = 512 * 1024
const PACKED_MAGIC = 'PAWSPT01'
const PACKED_HEADER_BYTES = 12
const PACKED_RECORD_BYTES = 9

export function wsiGrade(properties) {
  const value = properties?.measurements?.grade ?? properties?.grade
  const grade = typeof value === 'string' ? Number(value.replace(/\+$/, '')) : value
  if (Number.isInteger(grade) && grade >= 0 && grade <= 3) return grade
  const label = properties?.classification?.name || ''
  return Number(/([123])\+/.exec(label)?.[1]) || 0
}

// Find a safe end for a batch in compact or pretty-printed GeoJSON. Commas
// inside coordinates, properties, or strings do not separate features.
function lastSeparator(text) {
  let depth = 0
  let quoted = false
  let last = -1
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '\\') i++
      else if (char === '"') quoted = false
    } else if (char === '"') quoted = true
    else if (char === '{' || char === '[') depth++
    else if (char === '}' || char === ']') {
      if (depth === 0) break
      depth--
    } else if (char === ',' && depth === 0) last = i
  }
  return last
}

// The slide exporter writes a FeatureCollection with one point per line.
// Keep just the trailing incomplete feature between reads; JSON.parse never
// needs a string or an object graph the size of the original slide.
export async function readPointBatches(
  file, consume, onProgress, chunkBytes = CHUNK_BYTES, consumePacked,
) {
  const headerBytes = await file.slice(0, PACKED_HEADER_BYTES).arrayBuffer()
  const packedHeader = new Uint8Array(headerBytes)
  const magic = new TextDecoder().decode(packedHeader.subarray(0, 8))
  if (magic === PACKED_MAGIC) {
    if (packedHeader.byteLength !== PACKED_HEADER_BYTES) throw new Error('核坐标文件头不完整')
    const view = new DataView(headerBytes)
    const count = view.getUint32(8, true)
    const expectedSize = PACKED_HEADER_BYTES + count * PACKED_RECORD_BYTES
    if (!Number.isSafeInteger(expectedSize) || file.size !== expectedSize) {
      throw new Error('核坐标二进制文件大小无效')
    }
    if (!consumePacked) throw new Error('当前查看器不支持二进制核坐标')
    const recordsPerChunk = Math.max(1, Math.floor(chunkBytes / PACKED_RECORD_BYTES))
    const recordsPerRead = recordsPerChunk
    let recordOffset = 0
    while (recordOffset < count) {
      const records = Math.min(recordsPerRead, count - recordOffset)
      const start = PACKED_HEADER_BYTES + recordOffset * PACKED_RECORD_BYTES
      const bytes = await file.slice(start, start + records * PACKED_RECORD_BYTES).arrayBuffer()
      consumePacked(new Uint8Array(bytes))
      recordOffset += records
      onProgress?.((PACKED_HEADER_BYTES + recordOffset * PACKED_RECORD_BYTES) / file.size)
    }
    if (count === 0) onProgress?.(1)
    return
  }

  let header = ''
  let remainder = ''
  let lineFormat = false
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let hasBatch = false
  for (let offset = 0; offset < file.size; offset += chunkBytes) {
    const end = Math.min(file.size, offset + chunkBytes)
    const bytes = await file.slice(offset, end).arrayBuffer()
    remainder += decoder.decode(bytes, { stream: end < file.size })
    if (!header) {
      const match = /"features"\s*:\s*\[/.exec(remainder)
      if (match) {
        const start = match.index + match[0].length
        header = remainder.slice(0, start)
        remainder = remainder.slice(start)
        lineFormat = header === '{"type":"FeatureCollection","features":[' &&
          remainder.startsWith('\n{"type":"Feature","geometry":{"type":"Point"')
      }
    }
    if (header && end < file.size) {
      // Only take the exporter fast path at a feature boundary, so a newline
      // inside a multi-line property cannot split a record.
      const separator = lineFormat
        ? remainder.lastIndexOf(',\n{"type":"Feature"') : lastSeparator(remainder)
      if (separator >= 0) {
        const features = JSON.parse(`[${remainder.slice(0, separator)}]`)
        if (!features.length) throw new Error('核坐标记录为空')
        await consume(features)
        hasBatch = true
        remainder = remainder.slice(separator + 1)
      }
    }
    if (remainder.length > 4 * 1024 * 1024) throw new Error('WSI 核坐标记录过长')
    onProgress?.(end / file.size)
  }
  const tail = JSON.parse(header + remainder)
  if (tail?.type !== 'FeatureCollection' || !Array.isArray(tail.features) ||
      (hasBatch && !tail.features.length)) {
    throw new Error('核坐标文件应为 GeoJSON FeatureCollection')
  }
  await consume(tail.features)
}

// Preserve half-open viewport boundaries when the inverse level-0 transform
// turns an exact pixel center (123.5) into e.g. 123.49999999999.
function gridCoordinate(value, origin, scale) {
  const coordinate = (value - origin) * scale
  const center = Math.floor(coordinate) + 0.5
  return Math.abs(coordinate - center) < 1e-8 ? center : coordinate
}

// A compact --keep-analysis run predating dab.bin contains a parallel GeoJSON.
// Verify IDs, positions and grades against each packed batch before using its DAB.
export async function readAnalysisScores(analysis, points, transform, count, onProgress) {
  const { originX, originY, scaleX, scaleY } = transform
  const scores = new Float64Array(count)
  let ordinal = 0
  await readPointBatches(analysis, async (features) => {
    if (ordinal + features.length > count) throw new Error('DAB 明细核数不一致')
    const start = PACKED_HEADER_BYTES + ordinal * PACKED_RECORD_BYTES
    const view = new DataView(await points.slice(start, start + features.length * PACKED_RECORD_BYTES).arrayBuffer())
    for (const [i, feature] of features.entries()) {
      const props = feature?.properties
      const score = wsiDabValue(props)
      const offset = i * PACKED_RECORD_BYTES
      const [x, y] = feature?.geometry?.coordinates ?? []
      if (feature?.geometry?.type !== 'Point' || wsiNucleusId(props) !== ordinal || score === null ||
          wsiGrade(props) !== view.getUint8(offset + 8) ||
          gridCoordinate(x, originX, scaleX) !== view.getUint32(offset, true) + 0.5 ||
          gridCoordinate(y, originY, scaleY) !== view.getUint32(offset + 4, true) + 0.5) {
        throw new Error('DAB 明细与核坐标不匹配')
      }
      scores[ordinal++] = score
    }
  }, onProgress)
  if (ordinal !== count) throw new Error('DAB 明细核数不一致')
  return scores
}

// Original counts stay available for reset. The point ordinal also identifies
// the full-precision score used by the corresponding contour in the worker.
export class WsiPointIndex {
  constructor(transform) {
    this.transform = transform
    this.columns = Math.ceil(transform.width / CELL_SIZE)
    this.cells = new Map()
    this.counts = [0, 0, 0, 0]
    this.size = 0
    this.geoScores = []
    this.idPrefix = 0
    this.otherIds = new Map()
  }

  addPoint(x, y, grade) {
    const { width, height } = this.transform
    if (!(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 &&
      x < width && y < height && Number.isInteger(grade) && grade >= 0 && grade <= 3)) return
    const key = Math.floor(y / CELL_SIZE) * this.columns + Math.floor(x / CELL_SIZE)
    let cell = this.cells.get(key)
    if (!cell) {
      cell = { points: [], counts: [0, 0, 0, 0] }
      this.cells.set(key, cell)
    }
    cell.points.push(x, y, grade, this.size++)
    cell.counts[grade]++
    this.counts[grade]++
  }

  add(features) {
    const { originX, originY, scaleX, scaleY, width, height } = this.transform
    for (const feature of features) {
      const geometry = feature?.geometry
      if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) continue
      const [sourceX, sourceY] = geometry.coordinates
      if (!Number.isFinite(sourceX) || !Number.isFinite(sourceY)) continue
      const x = gridCoordinate(sourceX, originX, scaleX)
      const y = gridCoordinate(sourceY, originY, scaleY)
      if (!(x >= 0 && y >= 0 && x < width && y < height)) continue
      if (this.geoScores) {
        const score = wsiDabValue(feature.properties)
        if (score === null) this.geoScores = null
        else this.geoScores.push(score)
        // Normal exports are ordered 0..N-1, so they need no per-ID map.
        // A reordered collection can still be matched without rounding scores.
        const id = wsiNucleusId(feature.properties)
        if (id === this.size && id === this.idPrefix) this.idPrefix++
        else if (id !== null) {
          if (id < this.idPrefix || this.otherIds.has(id)) this.duplicateId = true
          this.otherIds.set(id, this.size)
        }
      }
      this.addPoint(x, y, wsiGrade(feature.properties))
    }
  }

  addPacked(records) {
    if (records.length % PACKED_RECORD_BYTES !== 0) {
      throw new Error('核坐标二进制记录不完整')
    }
    const view = new DataView(records.buffer, records.byteOffset, records.byteLength)
    for (let offset = 0; offset < records.byteLength; offset += PACKED_RECORD_BYTES) {
      const x = view.getUint32(offset, true) + 0.5
      const y = view.getUint32(offset + 4, true) + 0.5
      const grade = view.getUint8(offset + 8)
      if (grade > 3) throw new Error('核坐标分级值无效')
      this.addPoint(x, y, grade)
    }
  }

  enableDab(thresholds, packed) {
    const values = packed?.values ?? this.geoScores
    if (!this.size || !values?.length) return false
    if (this.duplicateId) throw new Error('DAB 明细中有重复的核编号')
    if (values.length !== this.size) throw new Error('DAB 与核坐标数量不一致')
    for (const { points } of this.cells.values()) {
      for (let i = 0; i < points.length; i += 4) {
        const score = values[points[i + 3]]
        if (!Number.isFinite(score) || score < 0 || gradeFromDab(score, thresholds) !== points[i + 2]) {
          throw new Error('单核 DAB 与原始分级不一致')
        }
      }
    }
    this.scores = values
    this.tileStarts = packed?.starts
    this.originalThresholds = thresholds
    // Three binary searches per change, regardless of the number of nuclei.
    this.sortedScores = Float64Array.from(values).sort()
    return true
  }

  geoScore(id, fallback) {
    if (id === null || !(this.idPrefix || this.otherIds.size)) return fallback
    return this.scores[id < this.idPrefix ? id : this.otherIds.get(id)]
  }

  countsFor(thresholds) {
    if (!thresholds || !this.scores) return this.counts.slice()
    const [a, b, c] = thresholds.map((cutoff) => {
      let lo = 0
      let hi = this.size
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (this.sortedScores[mid] < cutoff) lo = mid + 1
        else hi = mid
      }
      return lo
    })
    return [a, b - a, c - b, this.size - c]
  }

  countsIn({ left, top, right, bottom }, thresholds = null) {
    const { width, height } = this.transform
    if (left <= 0 && top <= 0 && right >= width && bottom >= height) return this.countsFor(thresholds)
    const counts = [0, 0, 0, 0]
    if (left >= right || top >= bottom) return counts
    const startX = Math.max(0, Math.floor(left / CELL_SIZE))
    const startY = Math.max(0, Math.floor(top / CELL_SIZE))
    const endX = Math.min(this.columns, Math.ceil(right / CELL_SIZE))
    const endY = Math.ceil(Math.min(bottom, height) / CELL_SIZE)
    for (let row = startY; row < endY; row++) {
      for (let col = startX; col < endX; col++) {
        const cell = this.cells.get(row * this.columns + col)
        if (!cell) continue
        const x0 = col * CELL_SIZE
        const y0 = row * CELL_SIZE
        const full = x0 >= left && y0 >= top && x0 + CELL_SIZE <= right && y0 + CELL_SIZE <= bottom
        if (full && !thresholds) {
          for (let grade = 0; grade < 4; grade++) counts[grade] += cell.counts[grade]
          continue
        }
        const points = cell.points
        for (let i = 0; i < points.length; i += 4) {
          const x = points[i]
          const y = points[i + 1]
          if (full || (x >= left && y >= top && x < right && y < bottom)) {
            const grade = thresholds && this.scores
              ? gradeFromDab(this.scores[points[i + 3]], thresholds) : points[i + 2]
            counts[grade]++
          }
        }
      }
    }
    return counts
  }
}
