import {
  AlertTriangle,
  Check,
  Crosshair,
  Layers3,
  Loader2,
  Move3d,
  RotateCcw,
  X,
} from 'lucide-react'
import { formatSigned } from '../utils/slideView'
import { ToolPicker } from './Toolbar'

export default function RegistrationBar({
  hasIhcImage,
  hasIhcAnnotation,
  annotationLoading,
  annotationError,
  annotationOffset,
  imageOffset,
  alignTarget,
  onSelectAlignTarget,
  onResetOffset,
  anchorMode,
  anchorPair,
  onToggleAnchorMode,
  onFinishAnchor,
  onCancelAnchor,
  hasBothImages,
  splitView,
}) {
  const offset = alignTarget === 'annotation' ? annotationOffset : imageOffset
  const targets = [
    {
      key: 'image',
      label: 'IHC 图像',
      icon: Move3d,
      title: '微调 IHC 图像位置',
      disabled: !hasIhcImage,
    },
    {
      key: 'annotation',
      label: 'IHC 标测',
      icon: annotationLoading ? Loader2 : annotationError ? AlertTriangle : Layers3,
      title: annotationError || '微调 IHC GeoJSON 标测位置',
      disabled: !hasIhcAnnotation,
    },
  ]
  return (
    <>
      <ToolPicker
        label="微调目标"
        items={targets}
        value={alignTarget}
        onChange={onSelectAlignTarget}
      />
      <div role="group" aria-label="锚点配准" className="bar-group">
        <button
          type="button"
          className="bar-button"
          onClick={onToggleAnchorMode}
          disabled={!hasBothImages || !splitView}
          aria-pressed={anchorMode}
          title={
            !hasBothImages
              ? '需要同时具备 HE 与 IHC 切片才能使用锚点配准'
              : !splitView
                ? '锚点配准需要两张画布，请切换到 2 View'
                : '在任一切片放置锚点，再拖动另一侧锚点对齐'
          }
        >
          <Crosshair />
          锚点
        </button>
        {anchorMode && (
          <>
            <button
              type="button"
              className="bar-button"
              onClick={onFinishAnchor}
              disabled={!anchorPair}
              title="按两个锚点的偏移量移动 IHC 标测"
            >
              <Check />
              完成
            </button>
            <button
              type="button"
              className="bar-button"
              onClick={onCancelAnchor}
              title="取消锚点配准（Esc）"
            >
              <X />
              取消
            </button>
          </>
        )}
      </div>
      <span className="bar-divider" />
      <div role="group" aria-label="当前偏移" className="flex items-center gap-3">
        偏移
        <span className="bar-value">X {formatSigned(offset.x)}</span>
        <span className="bar-value">Y {formatSigned(offset.y)}</span>
        <button
          type="button"
          className="bar-button"
          onClick={onResetOffset}
          disabled={offset.x === 0 && offset.y === 0}
          title={`重置${alignTarget === 'image' ? '图像' : '标测'}偏移`}
          aria-label="重置当前偏移"
        >
          <RotateCcw />
          重置
        </button>
      </div>
      <span className="bar-hint ml-auto">
        {anchorMode ? 'Esc 取消锚点' : '方向键微调 · 每次 1 px'}
      </span>
    </>
  )
}
