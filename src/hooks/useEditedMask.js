import { useEffect, useRef, useState } from 'react'
import {
  applyMaskOperations,
  createBinaryMaskSurface,
  makeTintedMaskUrl,
} from '../utils/maskEditing'

/**
 * Keeps a live, edited version of the imported tumor mask.
 * Returns a tinted preview URL for the viewers and the binary surface used
 * for PNG export. Operations are replayed whenever undo/redo changes them.
 */
export function useEditedMask(image, operations) {
  const [preview, setPreview] = useState(null)
  const [surface, setSurface] = useState(null)
  const previewUrlRef = useRef(null)

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  useEffect(() => {
    const url = image?.url
    if (!url) {
      setPreview(null)
      setSurface(null)
      return undefined
    }

    let cancelled = false
    createBinaryMaskSurface(url)
      .then(async (nextSurface) => {
        applyMaskOperations(nextSurface, operations)
        const tintedUrl = await makeTintedMaskUrl(nextSurface)
        if (cancelled) {
          URL.revokeObjectURL(tintedUrl)
          return
        }
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = tintedUrl
        setPreview({ url: tintedUrl, width: nextSurface.width, height: nextSurface.height })
        setSurface(nextSurface)
      })
      .catch(() => {
        if (cancelled) return
        setPreview(null)
        setSurface(null)
      })

    return () => {
      cancelled = true
    }
  }, [image?.url, operations])

  return { preview, surface }
}
