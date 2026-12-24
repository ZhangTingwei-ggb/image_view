import test from 'node:test'
import assert from 'node:assert/strict'
import { getMaskReviewStatus, attachAnnotationTask, restoreMaskReview, readAnnotationTask } from './annotationPackage.js'

const sample = { sample_id: 'TJ0001', split: 'val', group_id: '1', he: 'he/a', ihc: 'ihc/b', mask: 'mask/c' }
const task = { task_id: 'TJ', format: 'pathoalign-annotation-task', version: 1, expected_samples: 1, input_modality: 'IHC', samples: [sample] }
const group = { id: 'a', he: { name: 'a', path: 'he/a' }, ihc: { name: 'b', path: 'ihc/b' }, mask: { name: 'c', path: 'mask/c' } }
const record = { ...sample, slide_id: null, marker: null, source_names: { he: 'a', ihc: 'b', mask: 'c' }, review_status: 'other', class_id: 0,
  annotation: { maskReviewed: true, maskLabel: 'other', maskOps: [] } }
const manifest = { format: 'pathoalign-mask-segmentation', version: 3, task_id: 'TJ', expected_samples: 1, masks: [record] }

test('pending, legacy and explicit other remain distinct', () => {
  assert.equal(getMaskReviewStatus({ maskLabel: 'other' }), 'pending')
  assert.equal(getMaskReviewStatus({ maskLabel: 'dcis' }), 'labeled')
  assert.equal(getMaskReviewStatus(record.annotation), 'other')
})
test('task identity and restore are checked before dispatch', async () => {
  const file = { name: 'image_view_task.json', text: async () => JSON.stringify(task) }
  assert.deepEqual(await readAnnotationTask([{ file }]), task)
  await assert.rejects(readAnnotationTask([file, file]))
  assert.throws(() => attachAnnotationTask([], task))
  assert.throws(() => attachAnnotationTask([{ ...group, ihc: { name: 'b', path: 'he/b' } }], task))
  const groups = attachAnnotationTask([group], task)
  assert.equal(restoreMaskReview(manifest, groups, task)[0].payload.maskReviewed, true)
  assert.throws(() => restoreMaskReview({ ...manifest, task_id: 'wrong' }, groups, task))
  assert.throws(() => restoreMaskReview({ ...manifest, masks: [{ ...record, split: 'train' }] }, groups, task))
})


test('compact JSON restores pending strokes and explicit other without PNGs', async () => {
  const { reviewSnapshot } = await import('./annotationPackage.js')
  const groups = attachAnnotationTask([group], task)
  const stroke = { kind: 'brush', radius: 0.01, points: [[0.2, 0.3]] }
  for (const [maskLabel, maskReviewed, count] of [['other', false, 0], ['other', true, 0], ['dcis', true, 1], ['invasive', true, 1]]) {
    const a = { maskLabel, maskReviewed, maskOps: [stroke] }
    const m = reviewSnapshot({ annotationTask: task }, groups, { a }, 'now')
    assert.equal(m.summary.exported_masks, count)
    assert.equal(m.summary.pending_masks, Number(!maskReviewed))
    assert.deepEqual(restoreMaskReview(m, groups, task)[0].payload, a)
  }
})
