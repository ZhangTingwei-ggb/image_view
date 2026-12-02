import {
  CircleDot,
  Droplets,
  MousePointer2,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { GRADE_ORDER, IHC_GRADES } from '../utils/annotations'
import {
  DAB_THRESHOLD_MAX,
  DAB_THRESHOLD_STEP,
} from '../utils/dabGrades'

const TOOLS = [
  {
    key: 'pointer',
    label: '浏览',
    title: '浏览 / 平移（不编辑）',
    icon: MousePointer2,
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
  activeGrade,
  onSelectGrade,
  showGrades,
  onToggleShowGrades,
  canGrade,
  annotationFillOpacity,
  onAnnotationFillOpacityChange,
  dabThreshold,
  onDabThresholdChange,
  dabAvailable,
  gradedCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearGrades,
  onClose,
}) {
  const fillPercent = Math.round(annotationFillOpacity * 100)
  const dabPercent = Math.round((dabThreshold / DAB_THRESHOLD_MAX) * 100)

  return (
    <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-[#354257] bg-[#232529] px-2 py-1.5">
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
              title={disabled ? '当前切片组没有可分级的 IHC GeoJSON' : item.title}
              className={`flex h-7 items-center gap-1 rounded px-1.5 text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 md:gap-1 md:px-1.5 ${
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
        className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#3d4652] bg-[#2b2e33] px-1.5"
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
          className="opacity-slider w-[48px]"
          style={{
            width: '48px',
            ...sliderThumb('#e879f9'),
            background: sliderBackground(fillPercent, 0, 100, '#a78bfa'),
          }}
        />
        <span className="w-[24px] shrink-0 text-right font-mono text-[9px] text-[#a9b5c5]">
          {fillPercent}%
        </span>
      </label>

      <label
        className={`flex h-8 shrink-0 items-center gap-1 rounded-md border px-1.5 ${
          dabAvailable
            ? 'border-[#6d4256]/80 bg-[#32222c]'
            : 'border-[#3d4652] bg-[#2b2e33] opacity-50'
        }`}
        title={
          dabAvailable
            ? 'DAB 阳性阈值：细胞 DAB 光密度 >= 该值判为阳性（3+ 红），否则阴性（蓝）'
            : '当前标注没有 DAB 指标，需要先运行带 --viewer-metrics 的切割/判定流程'
        }
      >
        <Droplets className="h-3.5 w-3.5 shrink-0 text-[#eab7cd]" strokeWidth={1.7} />
        <span className="whitespace-nowrap text-[9.5px] text-[#d9b9c9]">DAB</span>
        <input
          type="range"
          min="0"
          max={DAB_THRESHOLD_MAX}
          step={DAB_THRESHOLD_STEP}
          value={dabThreshold}
          disabled={!dabAvailable}
          onChange={(event) => onDabThresholdChange(event.target.value)}
          aria-label="DAB 阳性阈值"
          className="opacity-slider w-[64px]"
          style={{
            width: '64px',
            ...sliderThumb('#f472b6'),
            background: sliderBackground(dabPercent, 0, 100, '#ef4444'),
          }}
        />
        <span className="w-[32px] shrink-0 text-right font-mono text-[9px] text-[#efc3d3]">
          {dabThreshold.toFixed(3)}
        </span>
      </label>

      <div
        className="flex h-8 shrink-0 items-center gap-0.5 rounded-md border border-[#3d4652] bg-[#2b2e33] px-1.5"
        title="手动等级：1–4 选择，Alt 点击/拖过清除；选等级会自动切到细胞核工具"
      >
        <span className="hidden whitespace-nowrap text-[9.5px] text-[#9aa6b4] lg:inline">
          手动等级
        </span>
        <div className="flex items-center">
          {GRADE_ORDER.map((key) => {
            const grade = IHC_GRADES[key]
            const active = activeGrade === key
            return (
              <button
                key={key}
                type="button"
                disabled={!canGrade}
                onClick={() => onSelectGrade(key)}
                aria-pressed={active}
                title={`${grade.label}（${grade.short}） · 快捷键 ${
                  GRADE_ORDER.indexOf(key) + 1
                }`}
                className={`flex h-6 items-center gap-1 rounded border px-1 text-[9.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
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

      <button
        type="button"
        onClick={onToggleShowGrades}
        aria-pressed={showGrades}
        title="按 IHC 阳性等级给细胞核着色"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-md border px-1.5 font-mono text-[9px] transition-colors ${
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
        <span className="hidden lg:inline">核等级着色</span>
        <span className="lg:hidden">着色</span>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1">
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
          onClick={onClearGrades}
          disabled={!gradedCount}
          title="清除当前切片组的手动细胞核分级（可撤销）"
          aria-label="清空分级"
          className="flex h-7 items-center gap-1 rounded-md border border-[#3d4652] bg-[#2b2e33] px-1.5 text-[9.5px] text-[#9aa5b3] transition-colors hover:border-[#8a4a4a] hover:text-[#f0b0b0] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden lg:inline">清空分级</span>
        </button>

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
