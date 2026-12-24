import { createRegionId, subtractGeometry, unionGeometries } from './annotations.js'

export const EMPTY_GROUP_ANNOTATIONS = Object.freeze({
  region: null,
  grades: {},
  maskOps: [],
  maskLabel: 'other',
  maskReviewed: false,
})

const HISTORY_LIMIT = 40

function cloneValue(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value))
}

function cloneGroup(group) {
  return {
    region: cloneValue(group.region || null),
    grades: { ...(group.grades || {}) },
    maskOps: cloneValue(Array.isArray(group.maskOps) ? group.maskOps : []),
    maskLabel: group.maskLabel || 'other',
    maskReviewed: group.maskReviewed === true ||
      (group.maskReviewed === undefined && ['dcis', 'invasive'].includes(group.maskLabel)),
  }
}

function ensureGroup(state, groupId) {
  return state.byGroup[groupId] || EMPTY_GROUP_ANNOTATIONS
}

/** Merge legacy { regions: [] } payloads into one geometry. */
function normalizeHydratePayload(payload) {
  if (!payload) return null
  const maskOps = Array.isArray(payload.maskOps) ? payload.maskOps : []
  const maskReviewed = cloneGroup(payload).maskReviewed
  if (payload.region) {
    return {
      region: payload.region,
      grades: payload.grades || {},
      maskOps,
      maskReviewed,
      maskLabel: payload.maskLabel || 'other',
    }
  }
  const legacy = Array.isArray(payload.regions) ? payload.regions : []
  if (!legacy.length) {
    return {
      region: null,
      grades: payload.grades || {},
      maskOps,
      maskReviewed,
      maskLabel: payload.maskLabel || 'other',
    }
  }
  let region = null
  legacy.forEach((regionlike) => {
    region = unionGeometries(region, regionlike?.geometry || regionlike)
  })
  return {
    region,
    grades: payload.grades || {},
    maskOps,
    maskReviewed,
    maskLabel: payload.maskLabel || 'other',
  }
}

function pushHistory(state, groupId) {
  const current = ensureGroup(state, groupId)
  const history = state.history[groupId] || { past: [], future: [] }
  const past = [...history.past, cloneGroup(current)].slice(-HISTORY_LIMIT)
  return {
    ...state.history,
    [groupId]: { past, future: [] },
  }
}

export function manualAnnotationsReducer(state, action) {
  switch (action.type) {
    case 'reset':
      return { byGroup: {}, history: {} }

    case 'hydrate': {
      const { groupId, payload } = action
      if (!groupId || state.byGroup[groupId]) return state
      const normalized = normalizeHydratePayload(payload)
      if (!normalized) return state
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: normalized,
        },
      }
    }

    case 'add-region': {
      const { groupId, geometry, tool } = action
      if (!groupId || !geometry) return state
      const current = ensureGroup(state, groupId)
      // Lasso / brush always merge into the single manual region layer.
      const region = unionGeometries(current.region, geometry)
      if (!region) return state
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, region },
        },
        history,
      }
    }

    case 'erase-regions': {
      const { groupId, geometry } = action
      if (!groupId || !geometry) return state
      const current = ensureGroup(state, groupId)
      if (!current.region) return state

      const region = subtractGeometry(current.region, geometry)
      if (!region) {
        const history = pushHistory(state, groupId)
        return {
          ...state,
          byGroup: {
            ...state.byGroup,
            [groupId]: { ...current, region: null },
          },
          history,
        }
      }
      if (region === current.region) return state
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, region },
        },
        history,
      }
    }

    case 'mask-edit': {
      const { groupId, op } = action
      if (!groupId || !op || !Array.isArray(op.points) || !op.points.length) {
        return state
      }
      const current = ensureGroup(state, groupId)
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: {
            ...current,
            maskOps: [...(current.maskOps || []), op],
          },
        },
        history,
      }
    }

    case 'mask-label': {
      const { groupId, label } = action
      if (!groupId || !['other', 'dcis', 'invasive'].includes(label)) return state
      const current = ensureGroup(state, groupId)
      if (current.maskLabel === label && current.maskReviewed) return state
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, maskLabel: label, maskReviewed: true },
        },
        history,
      }
    }

    case 'restore-masks': {
      let next = state
      for (const { groupId, payload } of action.records) {
        const current = ensureGroup(next, groupId)
        next = {
          byGroup: { ...next.byGroup, [groupId]: { ...current,
            maskLabel: payload.maskLabel, maskReviewed: payload.maskReviewed,
            maskOps: cloneValue(payload.maskOps) } },
          history: pushHistory(next, groupId),
        }
      }
      return next
    }

    case 'grade-start': {
      const { groupId } = action
      if (!groupId) return state
      return { ...state, history: pushHistory(state, groupId) }
    }

    case 'grade': {
      const { groupId, keys = [], grade } = action
      if (!groupId || !keys.length) return state
      const current = ensureGroup(state, groupId)
      const grades = { ...current.grades }
      let changed = false
      keys.forEach((key) => {
        if (!key) return
        if (grade) {
          if (grades[key] !== grade) {
            grades[key] = grade
            changed = true
          }
        } else if (Object.prototype.hasOwnProperty.call(grades, key)) {
          delete grades[key]
          changed = true
        }
      })
      if (!changed) return state
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, grades },
        },
      }
    }

    case 'undo': {
      const { groupId } = action
      const history = state.history[groupId]
      if (!groupId || !history?.past.length) return state
      const previous = history.past[history.past.length - 1]
      const current = ensureGroup(state, groupId)
      return {
        ...state,
        byGroup: { ...state.byGroup, [groupId]: cloneGroup(previous) },
        history: {
          ...state.history,
          [groupId]: {
            past: history.past.slice(0, -1),
            future: [cloneGroup(current), ...history.future].slice(0, HISTORY_LIMIT),
          },
        },
      }
    }

    case 'redo': {
      const { groupId } = action
      const history = state.history[groupId]
      if (!groupId || !history?.future.length) return state
      const next = history.future[0]
      const current = ensureGroup(state, groupId)
      return {
        ...state,
        byGroup: { ...state.byGroup, [groupId]: cloneGroup(next) },
        history: {
          ...state.history,
          [groupId]: {
            past: [...history.past, cloneGroup(current)].slice(-HISTORY_LIMIT),
            future: history.future.slice(1),
          },
        },
      }
    }

    case 'clear-group': {
      const { groupId } = action
      if (!groupId) return state
      const current = ensureGroup(state, groupId)
      if (
        !current.region &&
        !Object.keys(current.grades).length &&
        !(current.maskOps || []).length &&
        (current.maskLabel || 'other') === 'other' && !current.maskReviewed
      ) {
        return state
      }
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: {
            region: null,
            grades: {},
            maskOps: [],
            maskLabel: 'other',
            maskReviewed: false,
          },
        },
        history,
      }
    }

    case 'clear-grades': {
      const { groupId } = action
      if (!groupId) return state
      const current = ensureGroup(state, groupId)
      if (!Object.keys(current.grades).length) return state
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, grades: {} },
        },
        history,
      }
    }

    case 'clear-mask': {
      const { groupId } = action
      if (!groupId) return state
      const current = ensureGroup(state, groupId)
      if (!(current.maskOps || []).length) return state
      const history = pushHistory(state, groupId)
      return {
        ...state,
        byGroup: {
          ...state.byGroup,
          [groupId]: { ...current, maskOps: [] },
        },
        history,
      }
    }

    default:
      return state
  }
}

export function getGroupAnnotations(state, groupId) {
  if (!groupId) return EMPTY_GROUP_ANNOTATIONS
  return state.byGroup[groupId] || EMPTY_GROUP_ANNOTATIONS
}
