/**
 * Per-feature classification colors.
 *
 * The HE / IHC annotation layers used to render every feature with a single
 * fixed palette per layer (all green for IHC, all red for HE), which hid
 * per-cell classification colors embedded in the GeoJSON. This module reads
 * the classification color stored on each feature and falls back to the layer
 * palette when none is present.
 *
 * Supported shapes (in priority order):
 *   properties.classification.color  -> [r, g, b] (QuPath GeoJSON export)
 *                                    | 0xRRGGBB packed int | "#rrggbb" string
 *   properties.classification.colorRGB / colorRgb -> packed int (Java signed)
 *   properties.color                  -> same shapes (slideio-style exports)
 */

const PACKED_INT_MAX = 0xffffff

function clampChannel(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return Math.min(255, Math.max(0, Math.round(num)))
}

function rgbFromPackedInt(value) {
  let packed = Number(value)
  if (!Number.isFinite(packed)) return null
  // Java ints may be negative (e.g. -16776961 === 0xFF0000FF & 0xFFFFFFFF).
  packed = packed < 0 ? packed >>> 0 : packed
  // Drop an alpha byte if one is present.
  if (packed > PACKED_INT_MAX) packed = packed & PACKED_INT_MAX
  const r = (packed >> 16) & 0xff
  const g = (packed >> 8) & 0xff
  const b = packed & 0xff
  return [r, g, b]
}

function rgbFromArray(value) {
  if (!Array.isArray(value) || value.length < 3) return null
  const r = clampChannel(value[0])
  const g = clampChannel(value[1])
  const b = clampChannel(value[2])
  return r === null || g === null || b === null ? null : [r, g, b]
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

function rgbFromHex(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!HEX_COLOR_RE.test(trimmed)) return null
  const body = trimmed.slice(1)
  // #RRGGBB or #RRGGBBAA (alpha in the trailing byte, ignored for display)
  const r = parseInt(body.slice(0, 2), 16)
  const g = parseInt(body.slice(2, 4), 16)
  const b = parseInt(body.slice(4, 6), 16)
  return [r, g, b]
}

function rgbFromColorValue(value) {
  if (value == null) return null
  if (Array.isArray(value)) return rgbFromArray(value)
  if (typeof value === 'number') return rgbFromPackedInt(value)
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.startsWith('#')) return rgbFromHex(trimmed)
    if (/^\d+$/.test(trimmed)) return rgbFromPackedInt(Number(trimmed))
  }
  return null
}

function rgbCss([r, g, b]) {
  return `rgb(${r}, ${g}, ${b})`
}

// Legacy QuPath HE red clashes with the strong-positive grade red, so the app
// renders it as bright yellow. The upstream pipeline (ihc_dab_match.py) was
// changed to write this color too, so new exports are consistent.
const LEGACY_HE_RED = [255, 0, 0]
const HE_YELLOW = [255, 234, 0]

function normalizeLegacyRed(rgb) {
  if (!rgb) return null
  if (
    rgb[0] === LEGACY_HE_RED[0] &&
    rgb[1] === LEGACY_HE_RED[1] &&
    rgb[2] === LEGACY_HE_RED[2]
  ) {
    return HE_YELLOW
  }
  return rgb
}

/** Return { css, rgb } for a feature's classification color, or null. */
export function featureClassificationColor(feature) {
  const props = feature?.properties
  if (!props) return null
  const classification =
    typeof props.classification === 'object' && props.classification !== null
      ? props.classification
      : null

  const candidates = [
    classification?.color,
    classification?.colorRGB,
    classification?.colorRgb,
    classification?.colorrgb,
    props.color,
  ]
  for (const candidate of candidates) {
    const rgb = normalizeLegacyRed(rgbFromColorValue(candidate))
    if (rgb) return { css: rgbCss(rgb), rgb }
  }
  return null
}

/**
 * Leaflet path style for one annotation feature: per-feature classification
 * color when present, otherwise the layer palette. `fillOpacity` overrides
 * the palette's default so the UI can offer an adjustable control.
 */
export function annotationPathStyle(feature, palette, fillOpacity = palette.fillOpacity) {
  const custom = featureClassificationColor(feature)
  const stroke = custom?.css ?? palette.stroke
  const fill = custom?.css ?? palette.fill
  return {
    color: stroke,
    weight: palette.weight,
    opacity: 0.96,
    fillColor: fill,
    fillOpacity,
    lineCap: 'round',
    lineJoin: 'round',
  }
}

/** Leaflet circleMarker style for point features (same fallback rules). */
export function annotationPointStyle(feature, palette, fillOpacity = palette.fillOpacity) {
  const custom = featureClassificationColor(feature)
  const stroke = custom?.css ?? palette.stroke
  const fill = custom?.css ?? palette.fill
  return {
    radius: 4.5,
    color: stroke,
    weight: 1.5,
    opacity: 1,
    fillColor: fill,
    fillOpacity,
    interactive: false,
    className: 'annotation-path',
  }
}
