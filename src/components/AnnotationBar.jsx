import {
  CircleDot,
  Download,
  Eraser,
  Lasso,
  MousePointer2,
  Paintbrush,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { GRADE_ORDER, IHC_GRADES } from '../utils/annotations'

const TOOLS = [
  {
    key: 'pointer',
    label: '浏览',
    title: '浏览 / 平移（不编辑）',
    icon: MousePointer2,
  },
  {
    key: 'lasso',
    label: '套索',
    title: '按住左键沿肿瘤边缘拖动，松开自动闭合成多边形',
    icon: Lasso,
  },
  {
    key: 'brush',
    label: '画笔',
    title: '拖动涂抹区域；按住 Alt 临时切换为橡皮擦',
    icon: Paintbrush,
  },
  {
    key: 'eraser',
    label: '橡皮',
    title: '拖动擦除手动画出的区域',
    icon: Eraser,
  },
  {
    key: 'cell',
    label: '细胞核',
    title: '选择等级后点击或拖过细胞核进行 IHC 分级',
    icon: CircleDot,
  },
]

function sliderBackground(value, min, max, color) {
  const percent = ((value - min) / (max - min)) * 100
  return `linear-gradient(to right, ${color} 0%, ${color} ${percent}%, rgba(255,255,255,0.12) ${percent}%, rgba(255,255,255,0.12) 100%)`
}

const sliderThumb = (color) => ({
  '--thumb-color': color,
})

export default function AnnotationBar({
  tool,
  onSelectTool,
  brushRadius,
  onBrushRadiusChange,
  activeGrade,
  onSelectGrade,
  showGrades,
  onToggleShowGrades,
  canGrade,
  annotationFillOpacity,
  onAnnotationFillOpacityChange,
  regionCount,
  gradedCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClear,
  onExportRegions,
  canExportRegions,
  maskEditing = false,
  maskOpCount = 0,
  canExportMask = false,
  onExportMask,
  onClose,
}) {
  const fillPercent = Math.round(annotationFillOpacity * 100)
  const toolTitle = (item) => {
    if (!maskEditing || !['lasso', 'brush', 'eraser'].includes(item.key)) {
      return item.title
    }
    return `${item.title}（当前作用于肿瘤 mask 像素）`
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#354257] bg-[#232529] px-2 py-1.5">
      <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-[#3d4652] bg-[#2b2e33] p-0.5">
        {TOOLS.map((item) => {
          const Icon = item.icon
          const active = tool === item.key
          const disabled = item.key === 'cell' && !canGrade
          return (
            <button
              key={item.key}
              type="button"
              disabled={disabled}
              onClick={() => onSelectTool(item.key)}
              aria-pressed={active}
              title={disabled ? '当前切片组没有可分级的 IHC GeoJSON' : toolTitle(item)}
              className={`flex h-7 items-center gap-1 rounded px-1.5 text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 md:gap-1.5 md:px-2 ${
                active
                  ? 'bg-[#3d4557] text-[#e8ecf2] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#8f98a4] hover:bg-white/[0.04] hover:text-[#d2dded]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span className="hidden md:inline">{item.label}</span>
            </button>
          )
        })}
      </div>

      <label
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#3d4652] bg-[#2b2e33] px-2"
        title="HE / IHC 标注轮廓内的填充透明度（0 表示只保留轮廓）"
      >
        <span className="whitespace-nowrap text-[9.5px] text-[#9aa6b4]">填充</span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={fillPercent}
          onChange={(event) =>
            onAnnotationFillOpacityChange(Number(event.target.value) / 100)
          }
          aria-label="标注填充不透明度"
          className="opacity-slider w-[64px]"
          style={{
            ...sliderThumb('#e879f9'),
            background: sliderBackground(fillPercent, 0, 100, '#a78bfa'),
          }}
        />
        <span className="w-[28px] shrink-0 text-right font-mono text-[9px] text-[#a9b5c5]">
          {fillPercent}%
        </span>
      </label>

      {(tool === 'brush' || tool === 'eraser') && (
        <div
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#3d4652] bg-[#2b2e33] px-2"
          title={`画笔大小：${brushRadius} 图像像素（按住 Alt 临时切换为橡皮）`}
        >
          <span className="whitespace-nowrap text-[9.5px] text-[#9aa6b4]">笔刷</span>
          <input
            type="range"
            min="4"
            max="120"
            step="2"
            value={brushRadius}
            onChange={(event) => onBrushRadiusChange(Number(event.target.value))}
            aria-label="画笔大小（图像像素）"
            className="opacity-slider w-[72px]"
            style={{
              ...sliderThumb('#c4b5fd'),
              background: sliderBackground(brushRadius, 4, 120, '#8b7bf0'),
            }}
          />
          <span className="w-[34px] shrink-0 text-right font-mono text-[9px] text-[#a9b5c5]">
            {brushRadius}px
          </span>
        </div>
      )}

      {tool === 'cell' && (
        <div
          className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#3d4652] bg-[#2b2e33] px-2"
          title="阳性等级：1–4 选择，Alt 清除手动等级"
        >
          <span className="whitespace-nowrap text-[9.5px] text-[#9aa6b4]">
            阳性
          </span>
          <div className="flex items-center">
            {GRADE_ORDER.map((key) => {
              const grade = IHC_GRADES[key]
              const active = activeGrade === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectGrade(key)}
                  aria-pressed={active}
                  title={`${grade.label}（${grade.short}） · 快捷键 ${
                    GRADE_ORDER.indexOf(key) + 1
                  }`}
                  className={`flex h-6 items-center gap-1 rounded border px-1 text-[9.5px] transition-colors ${
                    active
                      ? 'border-white/25 bg-white/[0.07] text-[#e8ecf2]'
                      : 'border-transparent text-[#8f9aa8] hover:bg-white/[0.05]'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: grade.color }}
                  />
                  <span className="hidden lg:inline">{grade.label}</span>
                  <span className="lg:hidden">{grade.short}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onToggleShowGrades}
        aria-pressed={showGrades}
        title="按 IHC 阳性等级给细胞核着色"
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2 font-mono text-[9px] transition-colors ${
          showGrades
            ? 'border-[#6d5bd0]/70 bg-[#2d2748]/80 text-[#c9bdf5]'
            : 'border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] hover:text-[#c7d2e2]'
        }`}
      >
        <span className="flex items-center gap-0.5">
          {GRADE_ORDER.map((key) => (
            <span
              key={key}
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: IHC_GRADES[key].color }}
            />
          ))}
        </span>
        <span className="hidden sm:inline">核等级着色</span>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="撤销（Ctrl+Z）"
          aria-label="撤销标注"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] transition-colors hover:text-[#d2dded] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="重做（Ctrl+Shift+Z）"
          aria-label="重做标注"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] transition-colors hover:text-[#d2dded] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Redo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={!regionCount && !gradedCount && !maskOpCount}
          title={
            maskEditing
              ? '清除当前切片组对肿瘤 mask 的全部涂改（可撤销）'
              : '清空当前切片组的手动标注与分级'
          }
          className="flex h-7 items-center gap-1 rounded-md border border-[#3d4652] bg-[#2b2e33] px-1.5 text-[9.5px] text-[#9aa5b3] transition-colors hover:border-[#8a4a4a] hover:text-[#f0b0b0] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden sm:inline">清空</span>
        </button>
        <button
          type="button"
          onClick={onExportRegions}
          disabled={!canExportRegions}
          title="导出当前切片组的手动肿瘤区域（GeoJSON）"
          className="flex h-7 items-center gap-1 rounded-md border border-[#4b5a74] bg-[#2f3745] px-1.5 text-[9.5px] text-[#c5d2e4] transition-colors hover:border-[#6884ab] hover:text-[#e2ebf7] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden sm:inline">导出</span>
        </button>

        {maskEditing && (
          <button
            type="button"
            onClick={onExportMask}
            disabled={!canExportMask}
            title="导出涂改后的肿瘤 mask（灰度 PNG：肿瘤 255 / 背景 0）"
            className="flex h-7 items-center gap-1 rounded-md border border-[#6c4256] bg-[#382330] px-1.5 text-[9.5px] text-[#eab7cd] transition-colors hover:border-[#9b6380] hover:text-[#f8d6e5] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span className="hidden sm:inline">导出 Mask</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          title="退出标注模式"
          aria-label="退出标注模式"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-[#7f8a99] transition-colors hover:border-[#3d4652] hover:text-[#d2dded]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
