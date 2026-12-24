const DB_NAME = 'pathoalign-annotations'
const DB_VERSION = 1
const STORE_NAME = 'groupAnnotations'

let dbPromise = null

function openDatabase() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise

  dbPromise = new Promise((resolve) => {
    let request
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      resolve(null)
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })

  return dbPromise
}

/** Stable identity for a dataset across re-imports of the same files. */
export function getDatasetStorageKey(dataset) {
  if (!dataset) return null
  if (dataset.annotationTask?.task_id) return `task::${dataset.annotationTask.task_id}`
  const signature = (dataset.files || [])
    .map((file) =>
      [file.path || file.name || '', file.size || 0, file.lastModified || 0].join(':'),
    )
    .sort()
    .join('|')
  return `${dataset.name || 'dataset'}::${signature}`
}

/** Key format used before file metadata was included in the identity. */
export function getLegacyDatasetStorageKey(dataset) {
  if (!dataset) return null
  const first = dataset.files?.[0]
  return `${dataset.name || 'dataset'}::${dataset.files?.length || 0}::${
    first?.name || ''
  }`
}

/** Stable identity for a slice group across re-imports. */
export function getGroupStorageKey(group) {
  if (!group) return null
  return [
    group.he?.name || '',
    group.ihc?.name || '',
    group.heGeojson?.name || '',
    group.ihcGeojson?.name || '',
    group.mask?.name || '',
  ].join('|')
}

/** Group key used before Mask became part of the persisted identity. */
export function getLegacyGroupStorageKey(group) {
  if (!group) return null
  return [
    group.he?.name || '',
    group.ihc?.name || '',
    group.heGeojson?.name || '',
    group.ihcGeojson?.name || '',
  ].join('|')
}

function makeKey(datasetKey, groupKey) {
  return `${datasetKey}::${groupKey}`
}

export async function loadGroupAnnotation(datasetKey, groupKey) {
  if (!datasetKey || !groupKey) return null
  const db = await openDatabase()
  if (!db) return null

  return new Promise((resolve) => {
    let request
    try {
      request = db
        .transaction(STORE_NAME, 'readonly')
        .objectStore(STORE_NAME)
        .get(makeKey(datasetKey, groupKey))
    } catch {
      resolve(null)
      return
    }
    request.onsuccess = () => {
      const value = request.result
      resolve(value?.payload || null)
    }
    request.onerror = () => resolve(null)
  })
}

export async function saveGroupAnnotation(datasetKey, groupKey, payload) {
  if (!datasetKey || !groupKey) return false
  const db = await openDatabase()
  if (!db) return false

  return new Promise((resolve) => {
    let request
    try {
      request = db
        .transaction(STORE_NAME, 'readwrite')
        .objectStore(STORE_NAME)
        .put({
          key: makeKey(datasetKey, groupKey),
          datasetKey,
          groupKey,
          payload,
          updatedAt: Date.now(),
        })
    } catch {
      resolve(false)
      return
    }
    request.transaction.oncomplete = () => resolve(true)
    request.transaction.onabort = () => resolve(false)
    request.onerror = () => resolve(false)
  })
}

export async function deleteGroupAnnotation(datasetKey, groupKey) {
  if (!datasetKey || !groupKey) return false
  const db = await openDatabase()
  if (!db) return false

  return new Promise((resolve) => {
    let request
    try {
      request = db
        .transaction(STORE_NAME, 'readwrite')
        .objectStore(STORE_NAME)
        .delete(makeKey(datasetKey, groupKey))
    } catch {
      resolve(false)
      return
    }
    request.onsuccess = () => resolve(true)
    request.onerror = () => resolve(false)
  })
}
