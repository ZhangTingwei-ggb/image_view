import {
  Download,
  Eraser,
  Eye,
  EyeOff,
  Lasso,
  Loader2,
  MousePointer2,
  Paintbrush,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { MASK_LABELS } from '../utils/maskEditing'

const TOOLS = [
  {
    key: 'pointer',
    label: '浏览',
    title: '浏览 / 平移（不编辑 Mask）',
    icon: MousePointer2,
  },
  {
    key: 'lasso',
    label: '套索',
    title: '按住左键沿肿瘤边缘拖动，松开自动闭合并涂入 Mask',
    icon: Lasso,
  },
  {
    key: 'brush',
    label: '画笔',
    title: '拖动涂抹肿瘤区域；按住 Alt 临时切换为橡皮擦',
    icon: Paintbrush,
  },
  {
    key: 'eraser',
    label: '橡皮',
    title: '拖动从 Mask 中擦除肿瘤区域',
    icon: Eraser,
  },
]

function sliderBackground(value, min, max, color) {
  const percent = ((value - min) / (max - min)) * 100
  return `linear-gradient(to right, ${color} 0%, ${color} ${percent}%, rgba(255,255,255,0.12) ${percent}%, rgba(255,255,255,0.12) 100%)`
}

export default function MaskBar({
  tool,
  onSelectTool,
  brushRadius,
  onBrushRadiusChange,
  maskVisible,
  onToggleMask,
  maskOpacity,
  onMaskOpacityChange,
  maskOpCount = 0,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearMask,
  canExportMask,
  onExportMask,
  canExportTrainingMask,
  onExportTrainingMask,
  batchMaskCount = 0,
  batchExporting = false,
  batchExportProgress = null,
  onExportAllMasks,
  maskLabel = 'other',
  onSelectMaskLabel,
  onClose,
  embedded = false,
}) {
  return (
    <div
      className={`mask-toolbar ${
        embedded
          ? 'flex flex-nowrap items-center gap-1.5'
          : 'flex flex-wrap items-center gap-1.5 border-b border-[#354257] bg-[#232529] px-2 py-1.5'
      }`}
    >
      <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-[#3d4652] bg-[#2b2e33] p-0.5">
        {TOOLS.map((item) => {
          const Icon = item.icon
          const active = tool === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectTool(item.key)}
              aria-pressed={active}
              title={item.title}
              className={`flex h-7 items-center gap-1 rounded px-1.5 text-[10px] transition-colors md:gap-1.5 md:px-2 ${
                active
                  ? 'bg-[#3d4557] text-[#e8ecf2] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#8f98a4] hover:bg-white/[0.04] hover:text-[#d2dded]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      <div
        role="group"
        aria-label="Mask 类别"
        className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-[#3d4652] bg-[#2b2e33] p-0.5"
        title="为当前整张 Mask 选择类别；快捷键 1 / 2 / 3"
      >
        {MASK_LABELS.map((item) => {
          const active = maskLabel === item.key
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectMaskLabel?.(item.key)}
              aria-pressed={active}
              title={`${item.label}（快捷键 ${item.shortcut}）`}
              className={`flex h-7 items-center gap-1 rounded px-1.5 text-[9px] transition-colors ${
                active
                  ? 'bg-[#3d4557] text-[#e8ecf2]'
                  : 'text-[#8f98a4] hover:bg-white/[0.04] hover:text-[#d2dded]'
              }`}
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label.replace(/区域$/, '')}</span>
              <span className="font-mono text-[8px] opacity-60">{item.shortcut}</span>
            </button>
          )
        })}
      </div>

      <div
        role="group"
        aria-label="导出 Mask"
        className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-[#3d4652] bg-[#2b2e33] p-0.5"
      >
        <button
          type="button"
          onClick={onExportMask}
          disabled={!canExportMask}
          title="导出当前切片涂改后的二值 Mask（肿瘤 255 / 背景 0）"
          aria-label="导出当前 Mask"
          className="flex h-7 items-center gap-1 rounded px-1.5 text-[9px] text-[#b9cde7] transition-colors hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>导出 Mask</span>
        </button>
        <button
          type="button"
          onClick={onExportTrainingMask}
          disabled={!canExportTrainingMask}
          title="导出当前类别 PNG：背景 0，导管原位癌 1，浸润性癌 2，其他 3"
          aria-label="导出当前类别 Mask"
          className="flex h-7 items-center gap-1 rounded px-1.5 text-[9px] text-[#b7e3c5] transition-colors hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>类别 PNG</span>
        </button>
        <button
          type="button"
          onClick={onExportAllMasks}
          disabled={!batchMaskCount || batchExporting}
          title={
            batchExporting
              ? `正在导出 Mask：${batchExportProgress?.completed || 0} / ${batchExportProgress?.total || batchMaskCount}`
              : `批量导出当前数据集全部 ${batchMaskCount} 张 Mask 为 ZIP`
          }
          aria-label={`批量导出全部 Mask，共 ${batchMaskCount} 张`}
          className="flex h-7 items-center gap-1 rounded px-1.5 text-[9px] text-[#c8d8ee] transition-colors hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-35"
        >
          {batchExporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.7} />
          ) : (
            <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
          <span>
            {batchExporting
              ? `批量 ${batchExportProgress?.completed || 0}/${batchExportProgress?.total || batchMaskCount}`
              : `批量导出 ${batchMaskCount}`}
          </span>
        </button>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={maskVisible}
        aria-label="显示或隐藏 Mask"
        onClick={onToggleMask}
        title={maskVisible ? '隐藏 Mask 叠加' : '在切片上叠加 Mask'}
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[9.5px] transition-colors ${
          maskVisible
            ? 'border-[#4c6280]/80 bg-[#283443]/90 text-[#c8d8ee]'
            : 'border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] hover:text-[#c7d2e2]'
        }`}
      >
        {maskVisible ? (
          <Eye className="h-3.5 w-3.5" strokeWidth={1.7} />
        ) : (
          <EyeOff className="h-3.5 w-3.5" strokeWidth={1.7} />
        )}
        <span className="mask-aux">显示 Mask</span>
      </button>

      {maskVisible && (
        <label
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#3d4652] bg-[#2b2e33] px-2"
          title="Mask 叠加透明度"
        >
          <span className="mask-aux whitespace-nowrap text-[9.5px] text-[#9aa6b4]">
            Mask 透明度
          </span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={maskOpacity}
            onChange={(event) => onMaskOpacityChange?.(event.target.value)}
            aria-label="Mask 透明度"
            className="opacity-slider w-[28px]"
            style={{
              '--thumb-color': '#8eb5ff',
              background: sliderBackground(maskOpacity, 0, 1, '#8eb5ff'),
            }}
          />
          <span className="w-[24px] shrink-0 text-right font-mono text-[9px] text-[#a9b5c5]">
            {Math.round(maskOpacity * 100)}%
          </span>
        </label>
      )}

      <label
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#3d4652] bg-[#2b2e33] px-2"
        title={`画笔大小：${brushRadius} 图像像素（按住 Alt 临时切换为橡皮）`}
      >
        <span className="mask-aux whitespace-nowrap text-[9.5px] text-[#9aa6b4]">笔刷大小</span>
        <input
          type="range"
          min="4"
          max="120"
          step="2"
          value={brushRadius}
          onChange={(event) => onBrushRadiusChange(Number(event.target.value))}
          aria-label="画笔大小（图像像素）"
          className="opacity-slider w-[32px]"
          style={{
            '--thumb-color': '#a78bfa',
            background: sliderBackground(brushRadius, 4, 120, '#a78bfa'),
          }}
        />
        <span className="w-[28px] shrink-0 text-right font-mono text-[9px] text-[#a9b5c5]">
          {brushRadius}px
        </span>
      </label>

      <span className="mask-aux font-mono text-[9px] text-[#69758a]">
        涂改 {maskOpCount}
      </span>
      <span
        className="mask-aux whitespace-nowrap font-mono text-[8px] text-[#69758a]"
        title="Mask 模式下按 ↑ / ↓ 切换上一组 / 下一组"
      >
        ↑ / ↓ 切片
      </span>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="撤销（Ctrl+Z）"
          aria-label="撤销 Mask 涂改"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] transition-colors hover:text-[#d2dded] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="重做（Ctrl+Shift+Z）"
          aria-label="重做 Mask 涂改"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] transition-colors hover:text-[#d2dded] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onClearMask}
          disabled={!maskOpCount}
          title="清除当前切片组对 Mask 的全部涂改（可撤销）"
          className="flex h-7 items-center gap-1 rounded-md border border-[#3d4652] bg-[#2b2e33] px-1.5 text-[9.5px] text-[#9aa5b3] transition-colors hover:border-[#8a4a4a] hover:text-[#f0b0b0] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="mask-aux">清空涂改</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          title="退出 Mask 面板"
          aria-label="退出 Mask 面板"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-[#7f8a99] transition-colors hover:border-[#3d4652] hover:text-[#d2dded]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
