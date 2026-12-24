/** Portable task/return identities, independent of folder location and import method. */
export const TASK_FILE = 'image_view_task.json'
export const PACKAGE_METADATA_FILES = new Set([TASK_FILE, 'labels.json'])

const basename = (path = '') => String(path).split(/[\\/]/).pop()

export async function readAnnotationTask(entries) {
  const candidates = Array.from(entries || []).map((entry) => entry.file || entry)
    .filter((file) => file.name === TASK_FILE)
  if (!candidates.length) return null
  if (candidates.length !== 1) throw new Error('一次只导入一个标注任务文件夹')
  const task = JSON.parse(await candidates[0].text())
  if (task.format !== 'pathoalign-annotation-task' || task.version !== 1 ||
      !task.task_id || !Array.isArray(task.samples) || !task.samples.length ||
      task.expected_samples !== task.samples.length) {
    throw new Error('标注任务清单格式错误，请重新获取完整任务包')
  }
  if (task.input_modality !== 'IHC' || !/^[A-Za-z0-9_-]+$/.test(task.task_id)) throw new Error('任务编号或模态错误')
  const splits = new Map()
  const ids = new Set()
  for (const sample of task.samples) {
    if (typeof sample.sample_id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(sample.sample_id) || ids.has(sample.sample_id) ||
        !['train', 'val', 'test'].includes(sample.split) || !sample.group_id ||
        !sample.he || !sample.ihc || !sample.mask) {
      throw new Error('标注任务存在重复编号或缺少配对信息')
    }
    if (splits.has(sample.group_id) && splits.get(sample.group_id) !== sample.split) throw new Error('同组跨数据集划分')
    splits.set(sample.group_id, sample.split)
    ids.add(sample.sample_id)
  }
  return task
}

export function attachAnnotationTask(groups, task) {
  if (!task) return groups
  const byMask = new Map()
  for (const sample of task.samples) {
    const name = basename(sample.mask)
    if (byMask.has(name)) throw new Error(`任务 Mask 文件名重复：${name}`)
    byMask.set(name, sample)
  }
  const used = new Set()
  const result = groups.map((group) => {
    const sample = byMask.get(group.mask?.name)
    if (!sample || used.has(sample.sample_id) ||
        ['he', 'ihc', 'mask'].some(role => !('/' + group[role]?.path?.replaceAll('\\', '/')).endsWith('/' + sample[role])) ||
        basename(sample.he) !== group.he?.name || basename(sample.ihc) !== group.ihc?.name) {
      throw new Error('图像与任务清单不一致，请选择完整的“01_标注数据”文件夹，不要混入回传包')
    }
    used.add(sample.sample_id)
    return { ...group, annotationSample: sample }
  })
  if (used.size !== task.samples.length) {
    throw new Error(`任务包不完整：应有 ${task.samples.length} 组，实际 ${used.size} 组`)
  }
  const ordered = new Map(result.map(g => [g.annotationSample.sample_id, g]))
  return task.samples.map(s => ordered.get(s.sample_id))
}

export function getMaskReviewStatus(annotations) {
  // Old explicit cancer labels remain usable; old default 'other' is not proof of review.
  const reviewed = annotations?.maskReviewed === true ||
    (annotations?.maskReviewed === undefined && ['dcis', 'invasive'].includes(annotations?.maskLabel))
  return reviewed ? (annotations.maskLabel === 'other' ? 'other' : 'labeled') : 'pending'
}

export function maskReturnIdentity(group, index) {
  const sample = group.annotationSample
  const stem = (group.mask?.name || `mask-${index + 1}`).replace(/\.[^.]+$/, '')
  return {
    sample_id: sample?.sample_id || `sample_${String(index + 1).padStart(5, '0')}`,
    split: sample?.split || null,
    group_id: sample?.group_id || null,
    slide_id: sample?.slide_id || null,
    marker: sample?.marker || group.ihc?.name?.match(/_IHC_tile_(ER|PR|HER2|KI67)/i)?.[1] || null,
    source_names: { he: group.he?.name || null, ihc: group.ihc?.name || null, mask: group.mask?.name || stem },
  }
}

function csvCell(value) {
  const text = value == null ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function maskReturnCsv(records) {
  const columns = ['sample_id', 'split', 'group_id', 'slide_id', 'marker', 'review_status',
    'class_id', 'class_name', 'training_eligible', 'file', 'foreground_pixels', 'background_pixels']
  return '\ufeff' + [columns.join(','), ...records.map((record) =>
    columns.map((key) => csvCell(record[key])).join(','))].join('\r\n') + '\r\n'
}

export function createMaskReturnManifest(dataset, masks, skipped, includeImages, exportedAt) {
  const count = (predicate) => masks.filter(predicate).length
  return {
    format: 'pathoalign-mask-segmentation', version: 3,
    task_id: dataset.annotationTask?.task_id || null, dataset: dataset.name,
    expected_samples: dataset.annotationTask?.expected_samples || masks.length + skipped.length,
    exported_at: exportedAt, includes_original_images: includeImages,
    input_modality: dataset.annotationTask?.input_modality || null,
    png_encoding: { bit_depth: 8, color_type: 0, channels: 1, dtype: 'uint8' },
    pixel_encoding: { background: 0, other: 0, ductal_carcinoma_in_situ: 1, invasive_carcinoma: 2 },
    training_policy: '仅使用已选原位癌或浸润癌且 training_eligible=true 的样本；其他与未标样本整张排除，不作负样本。Mask 外保持 0。本清单不证明医生逐像素审核了边界。',
    summary: {
      exported_masks: masks.length,
      reviewed_masks: count((r) => r.review_status !== 'pending'),
      pending_masks: count((r) => r.review_status === 'pending'),
      other_masks: count((r) => r.review_status === 'other'),
      training_eligible_masks: count((r) => r.training_eligible),
      dcis_masks: count((r) => r.training_eligible && r.class_id === 1),
      invasive_masks: count((r) => r.training_eligible && r.class_id === 2),
      skipped_masks: skipped.length,
      masks_with_warnings: count((r) => r.warnings.length),
    },
    masks, skipped,
  }
}

export function maskReturnReadme(manifest) {
  const s = manifest.summary
  return `Mask 标注回传包\n\n任务：${manifest.task_id || manifest.dataset}\n导出时间：${manifest.exported_at}\n` +
    `应有 ${manifest.expected_samples} 组；已导出 ${s.exported_masks} 组；已选类别 ${s.reviewed_masks} 组；未标 ${s.pending_masks} 组；异常跳过 ${s.skipped_masks} 组。\n` +
    `原位癌 ${s.dcis_masks} 组，浸润癌 ${s.invasive_masks} 组，其他（不训练）${s.other_masks} 组。\n\n` +
    '给医生：直接发送下载的整个 ZIP 即可，不用解压、改名、再复制原图。未完成时也可导出备份，最终发送最新完整版本。\n' +
    '继续标注：先导入原“01_标注数据”文件夹，再点“恢复进度”，选择本包解压后的 labels.json。\n\n' +
    '给研究者：mask/ 是单通道类别 PNG（0 背景、1 原位癌、2 浸润癌）。labels.csv 可用 Excel 查看；labels.json 用于自动整理与恢复进度。\n' +
    '不要只根据全 0 判断已审核；以 review_status 区分 pending（未标）与 other（医生选其他）。两者都不训练。\n' +
    '本包默认不重复附带 HE/IHC，使用原任务包自动配对；研究者请运行 HistoBCaCAD 的 import_mask_package。\n'
}

export function restoreMaskReview(manifest, groups, task) {
  if (manifest.format !== 'pathoalign-mask-segmentation' || ![3, 4].includes(manifest.version) ||
      !Array.isArray(manifest.masks) || !task || manifest.expected_samples !== task.expected_samples ||
      manifest.masks.length + (manifest.skipped?.length || 0) !== groups.length || manifest.task_id !== task.task_id) {
    throw new Error('请选择同一任务保存的进度 JSON 或回传包内的 labels.json')
  }
  const byId = new Map(groups.map((group) => [group.annotationSample?.sample_id, group]))
  const used = new Set()
  for (const skipped of manifest.skipped || []) {
    if (!byId.has(skipped.sample_id) || used.has(skipped.sample_id)) throw new Error('异常记录编号错误')
    used.add(skipped.sample_id)
  }
  return manifest.masks.map((record) => {
    const group = byId.get(record.sample_id)
    const annotation = record.annotation
    if (!group || used.has(record.sample_id) || !annotation ||
        ['split', 'group_id', 'marker', 'slide_id'].some(k => record[k] !== (group.annotationSample[k] ?? null)) ||
        record.review_status !== getMaskReviewStatus(annotation) ||
        record.class_id !== { other: 0, dcis: 1, invasive: 2 }[annotation.maskLabel] ||
        !['other', 'dcis', 'invasive'].includes(annotation.maskLabel) ||
        typeof annotation.maskReviewed !== 'boolean' || !Array.isArray(annotation.maskOps) ||
        ['he', 'ihc', 'mask'].some((role) => record.source_names?.[role] !== group[role]?.name)) {
      throw new Error('回传记录与任务不匹配或标注信息损坏，未恢复任何记录')
    }
    for (const op of annotation.maskOps) {
      if (!['lasso', 'brush', 'eraser'].includes(op.kind) || !Array.isArray(op.points) ||
          !Number.isFinite(op.radius) || op.radius < 0 ||
          !op.points.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
        throw new Error('回传笔迹格式错误，未恢复任何记录')
      }
    }
    used.add(record.sample_id)
    return { groupId: group.id, payload: annotation }
  })
}

// Keep all decisions and unfinished strokes in JSON. Only cancer cases need a PNG.
export function reviewSnapshot(dataset, groups, byGroup, exportedAt, backup = false) {
  const records = groups.map((group, index) => {
    const current = byGroup[group.id]
    const status = getMaskReviewStatus(current)
    const label = status === 'labeled' ? current.maskLabel : 'other'
    return {
      ...maskReturnIdentity(group, index), review_status: status,
      class_id: { other: 0, dcis: 1, invasive: 2 }[label],
      training_eligible: status === 'labeled', file: null, warnings: [],
      exclusion_reason: status === 'pending' ? 'unreviewed' : status === 'other' ? 'other' : null,
      annotation: { maskLabel: label, maskReviewed: status !== 'pending', maskOps: current?.maskOps || [] },
    }
  })
  const manifest = createMaskReturnManifest(dataset, records, [], false, exportedAt)
  manifest.version = 4
  manifest.purpose = backup ? 'progress' : 'return'
  manifest.summary.exported_masks = backup ? 0 : manifest.summary.training_eligible_masks
  return manifest
}
