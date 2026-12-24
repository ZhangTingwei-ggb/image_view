import {
  Download, Eraser, Eye, EyeOff, Lasso, Loader2, MousePointer2, Paintbrush,
} from 'lucide-react'
import { MASK_LABELS } from '../utils/maskEditing'
import { EditHistory, ToolPicker, ToolbarSlider } from './Toolbar'

const TOOLS = [
  { key: 'pointer', label: '浏览', title: '浏览 / 平移（不编辑 Mask）', icon: MousePointer2 },
  { key: 'lasso', label: '套索', title: '沿边缘拖动，松开自动闭合并涂入 Mask（L）', icon: Lasso },
  { key: 'brush', label: '画笔', title: '拖动涂抹，按住 Alt 临时擦除（B）', icon: Paintbrush },
  { key: 'eraser', label: '橡皮', title: '拖动擦除 Mask（E）', icon: Eraser },
]

const LABELS = MASK_LABELS.map(({ key, label, color, shortcut }) => ({
  key, color, shortcut,
  label: label.replace(/区域$/, ''),
  title: key === 'other'
    ? `不确定或混合类型：导出全 0，不用于分型训练（快捷键 ${shortcut}）`
    : `仅将 Mask 前景标为${label}，背景保持 0（快捷键 ${shortcut}）`,
}))

export default function MaskBar({
  tool,
  onSelectTool,
  brushRadius,
  onBrushRadiusChange,
  maskVisible,
  onToggleMask,
  maskOpacity,
  onMaskOpacityChange,
  maskOpCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearMask,
  canExportTrainingMask,
  onExportTrainingMask,
  taskMode,
  batchMaskCount,
  batchExportProgress,
  onExportAllMasks,
  maskLabel,
  onSelectMaskLabel,
}) {
  const progress = batchExportProgress
    ? `${batchExportProgress.completed}/${batchExportProgress.total}`
    : null
  return (
    <>
      <ToolPicker label="Mask 工具" items={TOOLS} value={tool} onChange={onSelectTool} />
      <ToolPicker label="Mask 类别" items={LABELS} value={maskLabel} onChange={onSelectMaskLabel} />
      {!taskMode && <div role="group" aria-label="导出 Mask" className="bar-group">
        <button
          type="button"
          className="bar-button bar-export"
          onClick={onExportTrainingMask}
          disabled={!canExportTrainingMask}
          title="导出单通道 PNG：背景 0，原位癌前景 1，浸润癌前景 2；其他全 0，不用于分型训练"
          aria-label="导出当前类别 Mask"
        >
          <Download />
          导出类别
        </button>
        <button
          type="button"
          className="bar-button bar-export"
          onClick={onExportAllMasks}
          disabled={!batchMaskCount || Boolean(progress)}
          title={progress
            ? `正在导出 Mask：${progress}`
            : `打包 ${batchMaskCount} 组单通道类别 PNG和像素统计清单（默认不附原图）；其他全 0，不用于分型训练`}
          aria-label={`批量导出全部 Mask，共 ${batchMaskCount} 张`}
        >
          {progress ? <Loader2 className="animate-spin" /> : <Download />}
          {progress ? `批量 ${progress}` : `批量导出 ${batchMaskCount}`}
        </button>
      </div>}
      <span className="bar-divider" />
      <button
        type="button"
        className="bar-button"
        role="switch"
        aria-checked={maskVisible}
        aria-label="显示或隐藏 Mask"
        onClick={onToggleMask}
        title={maskVisible ? '隐藏 Mask 叠加' : '在切片上叠加 Mask'}
      >
        {maskVisible ? <Eye /> : <EyeOff />}
        显示 Mask
      </button>
      <ToolbarSlider
        label="透明度"
        ariaLabel="Mask 透明度"
        title="Mask 叠加透明度"
        max={1}
        step={0.01}
        value={maskOpacity}
        displayValue={`${Math.round(maskOpacity * 100)}%`}
        onChange={onMaskOpacityChange}
        disabled={!maskVisible}
      />
      <ToolbarSlider
        label="笔刷大小"
        ariaLabel="画笔大小（图像像素）"
        title="画笔和橡皮半径，单位为图像像素"
        min={4}
        max={120}
        step={2}
        value={brushRadius}
        displayValue={`${brushRadius}px`}
        onChange={onBrushRadiusChange}
      />
      <span className="bar-hint">↑ / ↓ 切片</span>
      <EditHistory
        label="Mask 涂改"
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onClear={onClearMask}
        count={maskOpCount}
        clearLabel="清空涂改"
        clearTitle="清除当前切片组对 Mask 的全部涂改（可撤销）"
      />
    </>
  )
}
