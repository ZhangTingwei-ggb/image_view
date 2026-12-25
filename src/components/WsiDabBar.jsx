import { RotateCcw } from 'lucide-react'
import { GRADE_ORDER, IHC_GRADES } from '../utils/annotations'
import { DAB_THRESHOLD_STEP } from '../utils/dabGrades'
import { moveWsiThreshold, wsiThresholdMax } from '../utils/wsiDab'
import { ToolbarSlider } from './Toolbar'

export default function WsiDabBar({ defaults, thresholds, onChange, status, compact }) {
  const values = thresholds ?? defaults
  const max = defaults && wsiThresholdMax(defaults)
  const change = (index, value) => onChange(moveWsiThreshold(values, index, value, max))
  const adjust = (event, index) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
    if (!direction) return
    event.preventDefault()
    const tick = values[index] / DAB_THRESHOLD_STEP
    const start = direction > 0 ? Math.floor(tick + 1e-9) : Math.ceil(tick - 1e-9)
    change(index, (start + direction * (event.shiftKey ? 10 : 1)) * DAB_THRESHOLD_STEP)
  }
  let unavailable = ''
  if (!defaults) unavailable = '缺少推理阈值，沿用原分级。'
  else if (status.dabError) unavailable = `${status.dabError}，沿用原分级。`
  else if (status.pointState === 'ready' && !status.dabAvailable && status.counts?.some(Boolean)) {
    unavailable = compact
      ? '缺少逐核 DAB，沿用原分级。可用 IHC_YOLO 的 backfill_dab 补充。'
      : '缺少逐核 DAB，沿用原分级。请检查 points.geojson 中的 DAB 明细。'
  }

  return (
    <div className="wsi-dab-bar" role="group" aria-label="WSI DAB 分级阈值">
      {values && (
        <div className="wsi-dab-controls">
          <span className="font-medium text-[#d0d9e7]">DAB 阈值</span>
          <div className="wsi-dab-sliders">
            {values.map((value, i) => {
              const grade = IHC_GRADES[GRADE_ORDER[i + 1]]
              const exactStep = Number(value.toFixed(3)) === value
              return (
                <ToolbarSlider
                  key={grade.key}
                  label={
                    <span className="flex items-center gap-1 font-mono">
                      <span className="bar-swatch" style={{ backgroundColor: grade.color }} />
                      {grade.short}
                    </span>
                  }
                  ariaLabel={`DAB ${grade.short} 阈值`}
                  title={unavailable || `${grade.label}下限：${value}（含等号）。原值 ${defaults[i]}。方向键微调，Shift 加速。`}
                  max={max}
                  step={exactStep ? DAB_THRESHOLD_STEP : 'any'}
                  value={value}
                  displayValue={value.toFixed(exactStep ? 3 : 6)}
                  onChange={(next) => change(i, next)}
                  onKeyDown={(event) => adjust(event, i)}
                  keepFocus
                  disabled={!status.dabAvailable}
                />
              )
            })}
          </div>
          <button
            type="button"
            className="bar-button"
            onClick={() => onChange(defaults)}
            disabled={!thresholds}
            aria-label="恢复原始 DAB 阈值"
            title="恢复本次推理的三个阈值和原始分级"
          >
            <RotateCcw />恢复原值
          </button>
        </div>
      )}
      {unavailable && <p className="py-1 text-[10px] text-[#e2b07d]">{unavailable}</p>}
    </div>
  )
}
