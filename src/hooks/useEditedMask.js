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
export function useEditedMask(image, operations, maskLabel = 'other') {
  const [preview, setPreview] = useState(null)
  const [surface, setSurface] = useState(null)
  const [loading, setLoading] = useState(false)
  const [sourceUrl, setSourceUrl] = useState(null)
  const previewUrlRef = useRef(null)

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    },
    [],
  )

  useEffect(() => {
    const url = image?.url
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
    setSurface(null)
    setSourceUrl(null)
    if (!url) {
      setLoading(false)
      return undefined
    }

    let cancelled = false
    setLoading(true)
    createBinaryMaskSurface(url)
      .then(async (nextSurface) => {
        applyMaskOperations(nextSurface, operations)
        const tintedUrl = await makeTintedMaskUrl(nextSurface, maskLabel)
        if (cancelled) {
          URL.revokeObjectURL(tintedUrl)
          return
        }
        previewUrlRef.current = tintedUrl
        setPreview({ url: tintedUrl, width: nextSurface.width, height: nextSurface.height })
        setSurface(nextSurface)
        setSourceUrl(url)
        setLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setPreview(null)
        setSurface(null)
        setSourceUrl(null)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [image?.url, maskLabel, operations])

  return { preview, surface, loading, sourceUrl }
}
