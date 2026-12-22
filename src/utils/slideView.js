import L from 'leaflet'

export function formatSigned(value) {
  // Anchor positions have two decimals, including after keyboard nudges.
  const rounded = Number(value.toFixed(2))
  return `${rounded >= 0 ? '+' : ''}${rounded}`
}

export function imageBounds(image) {
  if (!image?.url) return null
  return L.latLngBounds(
    [0, 0],
    [Number(image.height) || 1000, Number(image.width) || 1000],
  )
}

export function fitSlide(map, image) {
  const bounds = imageBounds(image)
  // Leaflet starts a pan if the old center lies outside new max bounds.
  // Fit the resized viewport first so that pan cannot displace the slide.
  map.setMaxBounds(null)
  if (!bounds) return
  map.invalidateSize()
  map.fitBounds(bounds, { padding: [12, 12], animate: false })
  map.setMaxBounds(bounds.pad(0.85))
}
