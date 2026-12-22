import polygonClipping from 'polygon-clipping'

/** IHC nucleus positivity grades. */
export const IHC_GRADES = {
  negative: {
    key: 'negative',
    label: '阴性',
    short: 'NEG',
    color: '#3b82f6',
    stroke: '#3b82f6',
    chip: 'border-[#2f5fa8]/80 bg-[#182538]/90 text-[#93c5fd]',
    dotClass: 'bg-[#3b82f6]',
  },
  weak: {
    key: 'weak',
    label: '弱阳性',
    short: '1+',
    color: '#a78bfa',
    stroke: '#a78bfa',
    chip: 'border-[#5d50a0]/80 bg-[#241f33]/90 text-[#c9bdf5]',
    dotClass: 'bg-[#a78bfa]',
  },
  moderate: {
    key: 'moderate',
    label: '中等阳性',
    short: '2+',
    color: '#ffa100',
    stroke: '#ffa100',
    chip: 'border-[#a06921]/80 bg-[#332414]/90 text-[#ffc978]',
    dotClass: 'bg-[#ffa100]',
  },
  strong: {
    key: 'strong',
    label: '强阳性',
    short: '3+',
    color: '#ef4444',
    stroke: '#ef4444',
    chip: 'border-[#8f3232]/80 bg-[#2c1717]/90 text-[#f7a3a3]',
    dotClass: 'bg-[#ef4444]',
  },
}

export const GRADE_ORDER = ['negative', 'weak', 'moderate', 'strong']
export const GRADE_COLORS = GRADE_ORDER.map((key) => IHC_GRADES[key].color)
export const DEFAULT_GRADE = 'negative'

/** Return true when an imported feature is a DAB / match-positive cell. */
export function isPositiveClassification(feature) {
  const props = feature?.properties
  if (!props) return false
  const classification =
    typeof props.classification === 'object' && props.classification !== null
      ? props.classification
      : null
  const name = String(classification?.name ?? props.classification ?? '').toLowerCase()
  if (name.includes('positive')) return true
  const color = Array.isArray(classification?.color)
    ? classification.color
    : Array.isArray(props.color)
      ? props.color
      : null
  if (color && color.length >= 3) {
    const [r, g, b] = color.map(Number)
    // IHC: Positive / HE: Positive（#ef4444）和券商旧的 #3b82f6 都算阳性
    if ((r === 239 && g === 68 && b === 68) || (r === 59 && g === 130 && b === 246)) {
      return true
    }
  }
  return false
}

/** Leaflet path style for one IHC grade. */
export function gradePathStyle(gradeKey, fillOpacity = 0) {
  const grade = IHC_GRADES[gradeKey] || IHC_GRADES.negative
  return {
    color: grade.stroke,
    weight: 1,
    opacity: 0.95,
    fillColor: grade.color,
    fillOpacity,
    lineCap: 'round',
    lineJoin: 'round',
  }
}

export const MANUAL_REGION_COLOR = '#a78bfa'

export function createRegionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `region-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** Stable key for a GeoJSON feature, matched between viewer and export. */
export function buildFeatureKeys(features = []) {
  const seen = new Map()
  return features.map((feature, index) => {
    const base =
      feature?.properties?.name ??
      feature?.properties?.id ??
      feature?.id ??
      `feature-${index}`
    const key = String(base)
    const count = seen.get(key) || 0
    seen.set(key, count + 1)
    return count === 0 ? key : `${key}#${count}`
  })
}

export function geometryFromMulti(multi) {
  const coordinates = multi?.filter((polygon) => polygon?.length)
  if (!coordinates?.length) return null
  if (coordinates.length === 1) {
    return { type: 'Polygon', coordinates: coordinates[0] }
  }
  return { type: 'MultiPolygon', coordinates }
}

function toMulti(geometry) {
  if (!geometry) return []
  if (geometry.type === 'Polygon') {
    return geometry.coordinates?.length ? [geometry.coordinates] : []
  }
  if (geometry.type === 'MultiPolygon') return geometry.coordinates || []
  return []
}

/**
 * Boolean OR of two geometries. Returns GeoJSON geometry or null.
 * Used to keep the manual tumor annotation as a single unioned region.
 */
export function unionGeometries(a, b) {
  const ma = toMulti(a)
  const mb = toMulti(b)
  if (!ma.length) return b ? geometryFromMulti(mb) : null
  if (!mb.length) return a ? geometryFromMulti(ma) : null

  let merged
  try {
    merged = polygonClipping.union(ma, mb)
  } catch {
    return a || b
  }

  const cleaned = (merged || [])
    .map((polygon) =>
      polygon
        .map((ring) => simplifyRing(ring, 0.4))
        .filter((ring) => ring.length >= 4),
    )
    .filter((polygon) => polygon.length)

  return geometryFromMulti(cleaned)
}

/** Ramer–Douglas–Peucker simplification for an open polyline. */
export function simplifyPath(points, tolerance) {
  if (!Array.isArray(points) || points.length <= 2) return points || []
  const sqTolerance = Math.max(0, tolerance) ** 2

  const getSqSegDist = (p, a, b) => {
    let x = a[0]
    let y = a[1]
    let dx = b[0] - x
    let dy = b[1] - y
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy)
      if (t > 1) {
        x = b[0]
        y = b[1]
      } else if (t > 0) {
        x += dx * t
        y += dy * t
      }
    }
    dx = p[0] - x
    dy = p[1] - y
    return dx * dx + dy * dy
  }

  const sqDistToSegment = (p, a, b) => getSqSegDist(p, a, b)

  const simplifyStep = (first, last, output) => {
    let maxSq = sqTolerance
    let index = -1
    for (let i = first + 1; i < last; i += 1) {
      const sq = sqDistToSegment(points[i], points[first], points[last])
      if (sq > maxSq) {
        index = i
        maxSq = sq
      }
    }
    if (index === -1) return
    if (index - first > 1) simplifyStep(first, index, output)
    output.push(points[index])
    if (last - index > 1) simplifyStep(index, last, output)
  }

  const output = [points[0]]
  simplifyStep(0, points.length - 1, output)
  output.push(points[points.length - 1])
  return output
}

function closeRing(points) {
  if (!Array.isArray(points) || points.length < 3) return []
  const ring = points.map((point) => [Number(point[0]), Number(point[1])])
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]])
  return ring.length >= 4 ? ring : []
}

function simplifyRing(ring, tolerance) {
  if (ring.length <= 4) return ring
  const open = ring.slice(0, -1)
  const simplified = simplifyPath(open, tolerance)
  return closeRing(simplified)
}

/** Normalize a freehand ring into a valid (multi)polygon. */
export function polygonFromPoints(points, options = {}) {
  const { tolerance = 0.5, simplifyTolerance = Math.max(0.35, tolerance) } =
    options
  const ring = closeRing(points)
  if (!ring.length) return null

  let normalized
  try {
    normalized = polygonClipping.union([ring])
  } catch {
    return { type: 'Polygon', coordinates: [ring] }
  }

  const cleaned = (normalized || [])
    .map((polygon) =>
      polygon
        .map((candidate) => simplifyRing(candidate, simplifyTolerance))
        .filter((candidate) => candidate.length >= 4),
    )
    .filter((polygon) => polygon.length)

  return geometryFromMulti(cleaned)
}

function circleRing(center, radius, segments = 14) {
  const ring = []
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2
    ring.push([
      center[0] + Math.cos(angle) * radius,
      center[1] + Math.sin(angle) * radius,
    ])
  }
  ring.push([ring[0][0], ring[0][1]])
  return ring
}

/**
 * Buffer a freehand stroke into a filled brush shape. Circles are spaced along
 * the path and unioned so the result is one clean polygon for export.
 */
export function brushShapeFromPath(points, radius, options = {}) {
  const r = Math.max(0.75, Number(radius) || 0)
  if (!Array.isArray(points) || !points.length) return null
  const simplifyTolerance = options.simplifyTolerance ?? Math.max(0.35, r * 0.06)

  const source =
    points.length > 1 ? simplifyPath(points, Math.max(0.4, r * 0.12)) : points
  const step = Math.max(1, r * 0.45)
  const circles = []
  let carry = 0

  const pushCircle = (point) => {
    circles.push([circleRing(point, r)])
  }

  if (source.length === 1) {
    pushCircle(source[0])
  } else {
    pushCircle(source[0])
    for (let i = 1; i < source.length; i += 1) {
      const prev = source[i - 1]
      const next = source[i]
      const dx = next[0] - prev[0]
      const dy = next[1] - prev[1]
      const distance = Math.hypot(dx, dy)
      if (distance < 0.01) continue
      let travelled = step - carry
      while (travelled <= distance) {
        const t = travelled / distance
        pushCircle([prev[0] + dx * t, prev[1] + dy * t])
        travelled += step
      }
      carry = distance - (travelled - step)
    }
    const last = source[source.length - 1]
    const lastCircle = circles[circles.length - 1]
    if (lastCircle) {
      const first = lastCircle[0][0]
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) > r * 0.5) {
        pushCircle(last)
      }
    }
  }

  if (!circles.length) return null
  const capped = circles.length > 600 ? circles.slice(0, 600) : circles

  let normalized
  try {
    normalized = polygonClipping.union(...capped)
  } catch {
    return null
  }

  const cleaned = (normalized || [])
    .map((polygon) =>
      polygon
        .map((ring) => simplifyRing(ring, simplifyTolerance))
        .filter((ring) => ring.length >= 4),
    )
    .filter((polygon) => polygon.length)

  return geometryFromMulti(cleaned)
}

export function subtractGeometry(geometry, eraser) {
  const base = toMulti(geometry)
  const cut = toMulti(eraser)
  if (!base.length || !cut.length) return geometry

  let result
  try {
    result = polygonClipping.difference(base, ...cut)
  } catch {
    return geometry
  }

  const cleaned = (result || [])
    .map((polygon) =>
      polygon
        .map((ring) => simplifyRing(ring, 0.4))
        .filter((ring) => ring.length >= 4),
    )
    .filter((polygon) => polygon.length)

  return geometryFromMulti(cleaned)
}

function ringArea(ring) {
  let area = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  }
  return Math.abs(area) / 2
}

export function geometryArea(geometry) {
  return toMulti(geometry).reduce((total, polygon) => {
    if (!polygon.length) return total
    const [outer, ...holes] = polygon
    return (
      total +
      ringArea(outer) -
      holes.reduce((sum, hole) => sum + ringArea(hole), 0)
    )
  }, 0)
}

function pointInRing(point, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersects =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi + Number.EPSILON) + xi
    if (intersects) inside = !inside
  }
  return inside
}

export function pointInGeometry(point, geometry) {
  return toMulti(geometry).some((polygon) => {
    if (!polygon.length) return false
    if (!pointInRing(point, polygon[0])) return false
    return !polygon.slice(1).some((hole) => pointInRing(point, hole))
  })
}

export function geometryCentroid(geometry) {
  const polygons = toMulti(geometry)
  if (!polygons.length || !polygons[0].length) return null
  const ring = polygons[0][0]
  let sumX = 0
  let sumY = 0
  const count = Math.max(1, ring.length - 1)
  for (let i = 0; i < ring.length - 1; i += 1) {
    sumX += ring[i][0]
    sumY += ring[i][1]
  }
  return [sumX / count, sumY / count]
}

export function pointInRegions(point, regions = []) {
  return regions.some((region) => pointInGeometry(point, region?.geometry ?? region))
}

/**
 * Attach IHC positivity grades (and tumor-region membership) to a copy of the
 * IHC GeoJSON before export.
 */
export function applyGradesToFeatureCollection(
  data,
  { keys = [], grades = {}, regions = [], autoGrades = {}, dabThreshold = null } = {},
) {
  if (!data?.features) return data
  const clone =
    typeof structuredClone === 'function'
      ? structuredClone(data)
      : JSON.parse(JSON.stringify(data))

  const hasThreshold =
    dabThreshold !== null && dabThreshold !== undefined && Number.isFinite(Number(dabThreshold))
  const threshold = hasThreshold ? Number(dabThreshold) : null
  if (hasThreshold) {
    clone.properties = {
      ...(clone.properties || {}),
      ihc_dab_threshold: threshold,
    }
  }

  const flatRegions = regions.map((region) => region?.geometry || region)

  clone.features = clone.features.map((feature, index) => {
    const key = keys[index] ?? `feature-${index}`
    const manual = Object.prototype.hasOwnProperty.call(grades, key)
    const gradeKey = grades[key] ?? autoGrades[key] ?? DEFAULT_GRADE
    const grade = IHC_GRADES[gradeKey] || IHC_GRADES.negative
    const centroid = geometryCentroid(feature.geometry)
    const inTumorRegion = centroid
      ? pointInRegions(centroid, flatRegions)
      : false
    return {
      ...feature,
      properties: {
        ...(feature.properties || {}),
        ihc_grade: grade.key,
        ihc_grade_label: grade.label,
        ihc_grade_color: grade.color,
        ihc_grade_manual: manual,
        ihc_grade_auto: Boolean(autoGrades[key]),
        in_tumor_region: inTumorRegion,
        ...(hasThreshold ? { ihc_dab_threshold: threshold } : {}),
      },
    }
  })

  return clone
}

export function buildManualAnnotationCollection(region, label = 'manual') {
  return {
    type: 'FeatureCollection',
    name: `${label} manual tumor region`,
    features: region
      ? [
          {
            type: 'Feature',
            id: 'manual-region-1',
            properties: {
              objectType: 'annotation',
              name: 'Tumor region',
              classification: { name: 'tumor_region', color: [167, 139, 250] },
              source: 'manual',
            },
            geometry: region,
          },
        ]
      : [],
  }
}

export function countGrades(grades = {}) {
  const counts = Object.fromEntries(GRADE_ORDER.map((key) => [key, 0]))
  Object.values(grades).forEach((gradeKey) => {
    if (counts[gradeKey] !== undefined) counts[gradeKey] += 1
  })
  return counts
}
