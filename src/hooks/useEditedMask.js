import { useEffect, useState } from 'react'
import {
  applyMaskOperations,
  createBinaryMaskSurface,
  makeTintedMaskUrl,
} from '../utils/maskEditing'

// Keep the previous preview on screen during a redraw of the same slice.
// Only the exact current set of strokes is eligible for export.
export function useEditedMask(image, operations, maskLabel = 'other') {
  const sourceUrl = image?.url
  const [edit, setEdit] = useState(null)
  const [preview, setPreview] = useState(null)

  useEffect(() => {
    if (!sourceUrl) {
      setEdit(null)
      setPreview(null)
      return
    }

    let cancelled = false
    createBinaryMaskSurface(sourceUrl)
      .then((surface) => {
        if (cancelled) return
        applyMaskOperations(surface, operations)
        setEdit({ sourceUrl, operations, surface })
      })
      .catch(() => {
        if (cancelled) return
        setEdit(null)
        setPreview(null)
      })

    return () => {
      cancelled = true
    }
  }, [sourceUrl, operations])

  const surface = edit?.sourceUrl === sourceUrl && edit?.operations === operations
    ? edit?.surface
    : null

  useEffect(() => {
    if (!surface) return
    let cancelled = false
    makeTintedMaskUrl(surface, maskLabel)
      .then((url) => {
        if (cancelled) URL.revokeObjectURL(url)
        else setPreview({ sourceUrl, url, width: surface.width, height: surface.height })
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [sourceUrl, surface, maskLabel])

  useEffect(() => {
    if (!preview) return
    return () => URL.revokeObjectURL(preview.url)
  }, [preview])

  return { preview: preview?.sourceUrl === sourceUrl ? preview : null, surface }
}
