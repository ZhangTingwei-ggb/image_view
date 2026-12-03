import {
  Activity,
  BarChart3,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react'
import { GRADE_ORDER, IHC_GRADES } from '../utils/annotations'

const GRADE_TINT = {
  negative: 'bg-[#3b82f6]',
  weak: 'bg-[#facc15]',
  moderate: 'bg-[#a78bfa]',
  strong: 'bg-[#ef4444]',
}

export default function StatsPanel({
  groupLabel,
  stats,
  collapsed = false,
  onToggleCollapsed,
}) {
  if (collapsed) {
    return (
      <div className="hidden w-11 shrink-0 flex-col items-center gap-2 border-l border-[#354257] bg-[#232426] py-2 transition-[width] duration-[160ms] ease-out motion-reduce:transition-none xl:flex">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="展开细胞统计"
          title="展开细胞统计"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#3d4652] bg-[#2b2e33] text-[#8f98a4] transition-colors hover:border-[#4c6280] hover:text-[#c8d8ee]"
        >
          <PanelRightOpen className="h-4 w-4" strokeWidth={1.7} />
        </button>
        <div
          className="flex select-none flex-col items-center gap-0.5 text-[#69717c]"
          style={{ writingMode: 'vertical-rl' }}
        >
          <span className="text-[9px] tracking-[0.2em]">CELL STATS</span>
        </div>
      </div>
    )
  }

  const total = stats?.total ?? 0
  const manual = stats?.manual ?? 0
  const positive = total - (stats?.counts.negative ?? 0)
  const positiveRate = total ? Math.round((positive / total) * 100) : 0

  return (
    <aside
      className="hidden w-[200px] shrink-0 flex-col border-l border-[#354257] bg-[#232426] transition-[width] duration-[160ms] ease-out motion-reduce:transition-none xl:flex"
      aria-label="细胞统计"
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#2f343d] px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <BarChart3 className="h-4 w-4 shrink-0 text-[#8eb5ff]" strokeWidth={1.8} />
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#e3e7ee]">细胞统计</div>
            <div
              className="truncate font-mono text-[8px] text-[#69758a]"
              title={groupLabel}
            >
              {groupLabel || '当前切片组'} · IHC
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="收起细胞统计"
          title="收起细胞统计"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#7f8a99] transition-colors hover:bg-white/[0.04] hover:text-[#d2dded]"
        >
          <PanelRightClose className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </div>

      {stats ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2.5 py-3">
          <div className="rounded-lg border border-[#333a45] bg-[#26292f] px-2.5 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] text-[#8b96a5]">总细胞数</span>
              {manual > 0 && (
                <span className="font-mono text-[8px] text-[#a78bfa]">
                  手动分级 {manual}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-end gap-2">
              <span className="font-mono text-[28px] font-semibold leading-8 text-[#eef1f6]">
                {total.toLocaleString()}
              </span>
              <span className="pb-1 text-[9px] text-[#69758a]">个细胞核</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {GRADE_ORDER.map((key) => {
              const grade = IHC_GRADES[key]
              const count = stats.counts[key] || 0
              const percent = total ? (count / total) * 100 : 0
              return (
                <div
                  key={key}
                  className="rounded-lg border border-[#2f3540] bg-[#24272d] px-2.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-[#b7c0cc]">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-sm ${GRADE_TINT[key]}`}
                      />
                      <span className="truncate">{grade.label}</span>
                      <span className="font-mono text-[8px] text-[#69758a]">
                        {grade.short}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-[#dbe2ec]">
                      {count.toLocaleString()}
                      <span className="ml-1 text-[8px] text-[#7c8694]">
                        {percent.toFixed(1)}%
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#15171c]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${percent}%`, backgroundColor: grade.color }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-auto rounded-lg border border-[#3a3230] bg-[#2a2320] px-2.5 py-2">
            <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.08em] text-[#a08878]">
              <Activity className="h-3 w-3" strokeWidth={1.8} />
              阳性率（≥1+）
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-[18px] font-semibold leading-6 text-[#f0c987]">
                {positiveRate}%
              </span>
              <span className="font-mono text-[8.5px] text-[#8a7c68]">
                {positive.toLocaleString()} / {total.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
          <BarChart3 className="h-6 w-6 text-[#3f4652]" strokeWidth={1.5} />
          <p className="text-[10.5px] leading-5 text-[#8b96a5]">
            该切片组没有 IHC GeoJSON，
            <br />
            导入带标测的 IHC 后这里会显示细胞分级统计。
          </p>
        </div>
      )}
    </aside>
  )
}
