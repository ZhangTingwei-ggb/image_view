import { CircleDot, Download, MousePointer2 } from 'lucide-react'
import { GRADE_ORDER, IHC_GRADES } from '../utils/annotations'
import { DAB_THRESHOLD_MAX, DAB_THRESHOLD_STEP } from '../utils/dabGrades'
import { EditHistory, ToolPicker, ToolbarSlider } from './Toolbar'

const GRADES = GRADE_ORDER.map((key, index) => {
  const { label, color, short } = IHC_GRADES[key]
  return {
    key, label, color,
    shortcut: String(index + 1),
    title: `${label}（${short}） · 快捷键 ${index + 1}`,
  }
})

export default function AnnotationBar({
  tool,
  onSelectTool,
  activeGrade,
  onSelectGrade,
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
  onExport,
  canExport,
  exportFileName,
}) {
  const tools = [
    {
      key: 'pointer',
      label: '浏览',
      title: '浏览 / 平移（不编辑）',
      icon: MousePointer2,
    },
    {
      key: 'cell',
      label: '细胞核',
      title: canGrade
        ? '选择等级后点击或拖过细胞核进行 IHC 分级'
        : '当前切片组没有可分级的 IHC GeoJSON',
      icon: CircleDot,
      disabled: !canGrade,
    },
  ]
  const fillPercent = Math.round(annotationFillOpacity * 100)
  return (
    <>
      <ToolPicker label="标注工具" items={tools} value={tool} onChange={onSelectTool} />
      <ToolPicker
        label="手动等级"
        items={GRADES}
        value={activeGrade}
        onChange={onSelectGrade}
        disabled={!canGrade}
      />
      <button
        type="button"
        className="bar-button bar-export"
        onClick={onExport}
        disabled={!canExport}
        title={canExport
          ? `下载配准并分级后的 IHC GeoJSON：${exportFileName}`
          : '当前切片组没有可导出的 IHC GeoJSON 标注'}
        aria-label="导出配准后的 GeoJSON"
      >
        <Download />
        导出 GeoJSON
      </button>
      <span className="bar-divider" />
      <ToolbarSlider
        label="填充"
        ariaLabel="标注填充不透明度"
        title="HE / IHC 标注轮廓内的填充透明度（0 表示只保留轮廓）"
        max={100}
        step={1}
        value={fillPercent}
        displayValue={`${fillPercent}%`}
        onChange={(value) => onAnnotationFillOpacityChange(value / 100)}
      />
      <ToolbarSlider
        label="DAB"
        ariaLabel="DAB 阳性阈值"
        title={dabAvailable
          ? 'DAB 光密度达到阈值时判为强阳性，否则为阴性。← / → 调整，按住 Shift 加速'
          : '当前标注没有 DAB 指标，需要先运行带 --viewer-metrics 的切割/判定流程'}
        max={DAB_THRESHOLD_MAX}
        step={DAB_THRESHOLD_STEP}
        value={dabThreshold}
        displayValue={dabThreshold.toFixed(3)}
        onChange={onDabThresholdChange}
        disabled={!dabAvailable}
      />
      <EditHistory
        label="标注"
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onClear={onClearGrades}
        count={gradedCount}
        clearLabel="清空分级"
        clearTitle="清除当前切片组的手动细胞核分级（可撤销）"
      />
    </>
  )
}
