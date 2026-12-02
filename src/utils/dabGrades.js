/**
 * DAB threshold → IHC / HE annotation grades.
 *
 * ihc_dab_match.py precomputes, for every IHC nucleus, the mean DAB optical
 * density inside that nucleus, plus the HE nuclei matched to it. Moving the
 * threshold in the browser only repeats the final comparison, so grading stays
 * instant and offline. Per-nucleus means are used instead of a cluster-max
 * aggregate because merging neighbouring nuclei let pale cells inherit a dark
 * neighbour's value.
 */

export const DAB_THRESHOLD_DEFAULT = 0.02
export const DAB_THRESHOLD_MIN = 0
export const DAB_THRESHOLD_MAX = 0.1
export const DAB_THRESHOLD_STEP = 0.001

export const DAB_PROP = 'pathoalign_dab'
export const DAB_CLUSTER_PROP = 'pathoalign_cluster_dab'
export const DAB_MATCH_PROP = 'pathoalign_matched_ihc'

export const POSITIVE_COLOR = [239, 68, 68]
export const NEGATIVE_COLOR = [0, 255, 0]
export const UNMATCHED_HE_COLOR = [255, 234, 0]

export function clampDabThreshold(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return DAB_THRESHOLD_DEFAULT
  return Math.min(DAB_THRESHOLD_MAX, Math.max(DAB_THRESHOLD_MIN, numeric))
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

/**
 * DAB value used for grading: the per-nucleus mean DAB is the primary metric
 * because it tracks the actual brown staining of that nucleus.
 *
 * Cluster-max used to take precedence, but it merges nearby independent nuclei
 * (up to ~28 in real patches) and lets a pale nucleus inherit a dark neighbour's
 * value, which made dark nuclei look negative and pale ones positive. It is now
 * only a fallback for old exports that predate per-nucleus means.
 */
export function featureDabValue(feature) {
  const props = feature?.properties
  if (!props) return null
  return (
    finiteNumber(props[DAB_PROP]) ?? finiteNumber(props[DAB_CLUSTER_PROP]) ?? null
  )
}

export function hasDabMetrics(features = []) {
  return features.some((feature) => featureDabValue(feature) !== null)
}

export function isDabPositive(feature, threshold) {
  const value = featureDabValue(feature)
  return value !== null && value >= threshold
}

/** key -> 'strong' for positive nuclei; negatives fall back to the default grade. */
export function computeIhcAutoGrades(features = [], keys = [], threshold = DAB_THRESHOLD_DEFAULT) {
  const grades = {}
  features.forEach((feature, index) => {
    if (isDabPositive(feature, threshold)) grades[keys[index]] = 'strong'
  })
  return grades
}

function cloneData(data) {
  if (!data?.features) return data
  if (typeof structuredClone === 'function') return structuredClone(data)
  return JSON.parse(JSON.stringify(data))
}

/**
 * Copy of the HE GeoJSON whose colors follow the matched IHC nuclei:
 * matched-positive -> red, matched-negative -> green, unmatched -> yellow.
 */
export function applyDabToHeData(data, positiveIhcKeys = new Set()) {
  if (!data?.features) return data
  const withMetrics = data.features.some((feature) =>
    Array.isArray(feature?.properties?.[DAB_MATCH_PROP]),
  )
  if (!withMetrics) return data

  const clone = cloneData(data)
  clone.features = clone.features.map((feature) => {
    const matches = feature?.properties?.[DAB_MATCH_PROP] || []
    const hasMatch = matches.length > 0
    const positive = matches.some((name) => positiveIhcKeys.has(String(name)))
    const color = positive
      ? [...POSITIVE_COLOR]
      : hasMatch
        ? [...NEGATIVE_COLOR]
        : [...UNMATCHED_HE_COLOR]
    return {
      ...feature,
      properties: {
        ...(feature.properties || {}),
        classification: {
          ...(feature.properties?.classification || {}),
          name: positive ? 'HE: Positive' : 'HE',
          color,
        },
      },
    }
  })
  return clone
}
