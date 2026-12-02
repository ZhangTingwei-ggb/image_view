import { useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  CircleDot,
  Download,
  FolderOpen,
  Hand,
  Lasso,
  Layers3,
  Move3d,
  Crosshair,
  RotateCcw,
} from 'lucide-react'

const STEPS = [
  { key: 'import', title: '导入数据', icon: FolderOpen },
  { key: 'layout', title: '视图布局', icon: Layers3 },
  { key: 'align', title: '对齐标测', icon: Move3d },
  { key: 'anchor', title: '锚点配准', icon: Crosshair },
  { key: 'draw', title: 'Mask', icon: Lasso },
  { key: 'grade', title: '细胞核分级', icon: CircleDot },
  { key: 'export', title: '导出', icon: Download },
]

/* 所有演示画布统一 612 × 144，正好铺满弹窗内容区 */
const W = 612
const H = 144

function StepShell({ step, children }) {
  const current = STEPS.find((item) => item.key === step)
  const Icon = current?.icon || Hand
  return (
    <div className="flex min-h-[260px] flex-col gap-3">
      <div className="flex items-center gap-2 text-[#c9d4e4]">
        <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#39435a] bg-[#262b38] text-[#87a8e0]">
          <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
        </span>
        <span className="text-[12px] font-medium">{current?.title}</span>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}

function Canvas({ children, label, svgRef, ...handlers }) {
  return (
    <div className="mt-2 overflow-hidden rounded-md border border-[#2f3642] bg-[#15171b]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-36 w-full touch-none select-none"
        role="img"
        aria-label={label}
        {...handlers}
      >
        <rect x={0} y={0} width={W} height={H} fill="#15171b" />
        {children}
      </svg>
    </div>
  )
}

/* ---------------- 导入 ---------------- */
function ImportStep() {
  const [mode, setMode] = useState('folder')
  const modes = [
    {
      key: 'folder',
      title: '四个目录',
      detail: '选择 he / ihc / he_geo / ihc_geo 四个子目录，自动配对。',
    },
    {
      key: 'file',
      title: '四个单文件',
      detail: '每个角色选择一张 TIFF + 对应 GeoJSON，手动配成一组。',
    },
    {
      key: 'drop',
      title: '直接拖入',
      detail: '把文件或文件夹拖进窗口，自动识别角色（也可以拖到对应卡片）。',
    },
  ]
  const current = modes.find((item) => item.key === mode)
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {modes.map((item) => {
        const active = mode === item.key
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => setMode(item.key)}
            className={`rounded-md border p-3 text-left transition-colors ${
              active
                ? 'border-[#4c6280] bg-[#263447] text-[#dce8fb]'
                : 'border-[#323842] bg-[#262a30] text-[#98a3b1] hover:border-[#3f4857]'
            }`}
          >
            <span className="block text-[11px] font-medium">{item.title}</span>
            <span className="mt-1.5 block text-[9.5px] leading-4">
              {item.detail}
            </span>
          </button>
        )
      })}
      <div className="col-span-full mt-1 rounded-md border border-[#2f3642] bg-[#242830] p-3 text-[9.5px] leading-4 text-[#8b96a5]">
        <div className="mb-1 text-[#a9bbcf]">当前方式</div>
        {current?.detail}
        <div className="mt-1.5 font-mono text-[9px] text-[#69758a]">
          he/…/he_tile_cx….tif　+　he_geo/…_HE.geojson　+　ihc/…_IHC_tile_HER2.tif　+　ihc_geo/…_IHC_HER2.geojson
        </div>
      </div>
    </div>
  )
}

/* ---------------- 视图布局 ---------------- */
const LAYOUTS = [
  { key: 'split', label: '2 View', detail: '左右双屏，HE / IHC 各一块画布，缩放与平移联动。' },
  { key: 'overlay', label: '叠加', detail: '单块画布上下叠放，HE 在下、IHC 在上，可分别调透明度。' },
  { key: 'he', label: 'HE 专注', detail: '只看 HE，仍可调 DAB 阈值观察 HE 匹配颜色。' },
  { key: 'ihc', label: 'IHC 专注', detail: '只看 IHC，适合逐颗细胞核分级。' },
]

function Tissue({ cx, cy, tone, r = 46 }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={tone} opacity="0.9" />
      <ellipse cx={cx - r * 0.35} cy={cy - r * 0.25} rx={7} ry={5.5} fill="#6d5568" opacity="0.55" />
      <ellipse cx={cx + r * 0.3} cy={cy + r * 0.05} rx={6.5} ry={5} fill="#6d5568" opacity="0.5" />
      <ellipse cx={cx - r * 0.05} cy={cy + r * 0.45} rx={6} ry={5} fill="#6d5568" opacity="0.45" />
    </g>
  )
}

function PanelLabel({ x, children, tone }) {
  return (
    <text x={x} y={22} fill={tone} fontSize={9.5} fontFamily="monospace">
      {children}
    </text>
  )
}

function LayoutStep() {
  const [mode, setMode] = useState('split')
  const active = LAYOUTS.find((item) => item.key === mode)
  return (
    <div className="flex flex-col">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        顶栏“视图布局”随时切换，四种模式共用同一套标注与配准偏移：
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {LAYOUTS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setMode(item.key)}
            aria-pressed={mode === item.key}
            className={`rounded-md border px-2 py-1 text-[9.5px] transition-colors ${
              mode === item.key
                ? 'border-[#4c6280] bg-[#263447] text-[#dce8fb]'
                : 'border-[#2f3642] bg-[#262a30] text-[#8b96a5] hover:text-[#c8d2e0]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <Canvas label={`视图布局演示：${active?.label}`}>
        {mode === 'overlay' ? (
          <g>
            <rect x={6} y={10} width={600} height={124} fill="#1b1d22" />
            <Tissue cx={286} cy={72} tone="#e8b7c8" r={48} />
            <Tissue cx={312} cy={80} tone="#d8b07a" r={48} />
            <PanelLabel x={16} tone="#a3bcd8">
              HE 100%
            </PanelLabel>
            <PanelLabel x={520} tone="#d8b07c">
              IHC 50%
            </PanelLabel>
          </g>
        ) : mode === 'split' ? (
          <g>
            <rect x={6} y={10} width={292} height={124} fill="#1b1d22" />
            <rect x={314} y={10} width={292} height={124} fill="#1f1a18" />
            <Tissue cx={152} cy={74} tone="#e8b7c8" />
            <Tissue cx={460} cy={74} tone="#d8b07a" />
            <PanelLabel x={16} tone="#a3bcd8">
              HE
            </PanelLabel>
            <PanelLabel x={324} tone="#d8b07c">
              IHC
            </PanelLabel>
          </g>
        ) : (
          <g>
            <rect x={186} y={10} width={240} height={124} fill={mode === 'he' ? '#1b1d22' : '#1f1a18'} />
            <Tissue cx={306} cy={74} tone={mode === 'he' ? '#e8b7c8' : '#d8b07a'} />
            <PanelLabel x={196} tone={mode === 'he' ? '#a3bcd8' : '#d8b07c'}>
              {mode === 'he' ? 'HE 专注' : 'IHC 专注'}
            </PanelLabel>
          </g>
        )}
      </Canvas>
      <div className="mt-2 flex items-center justify-between px-1">
        <span className="text-[10px] text-[#8b96a5]">{active?.detail}</span>
        <span className="font-mono text-[9px] text-[#69748a]">{active?.label}</span>
      </div>
    </div>
  )
}

/* ---------------- 对齐标测（拖动滑块，把组织对到参考十字） ---------------- */
function AlignStep() {
  const [offset, setOffset] = useState(-24)
  const aligned = Math.abs(offset) <= 1
  return (
    <div className="flex flex-col">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        HE（粉）与 IHC（棕）是同一张切片，但常常错开几像素。拖动滑块把 IHC
        组织移回参考十字；实际中用“微调目标：图像 / 标测”加方向键微调。
      </p>
      <Canvas label="对齐标测演示">
        <rect x={6} y={10} width={292} height={124} fill="#1b1d22" />
        <rect x={314} y={10} width={292} height={124} fill="#1f1a18" />
        {[152, 460].map((cx) => (
          <g key={cx} stroke="#55637a" strokeWidth={1} strokeDasharray="4 3">
            <line x1={cx - 52} y1={72} x2={cx + 52} y2={72} />
            <line x1={cx} y1={20} x2={cx} y2={124} />
          </g>
        ))}
        <Tissue cx={152} cy={72} tone="#e8b7c8" />
        <g transform={`translate(${offset}, 0)`} style={{ transition: 'transform 0.18s ease-out' }}>
          <Tissue cx={460} cy={72} tone="#d8b07a" />
        </g>
        <PanelLabel x={16} tone="#a3bcd8">
          HE
        </PanelLabel>
        <PanelLabel x={324} tone="#d8b07c">
          IHC
        </PanelLabel>
        {aligned && (
          <g>
            <rect x={16} y={120} width={64} height={13} rx={2} fill="#134e3a" />
            <text x={22} y={130} fill="#6ee7b7" fontSize={9} fontFamily="monospace">
              ALIGNED
            </text>
          </g>
        )}
      </Canvas>
      <div className="mt-2 flex items-center gap-2 px-1">
        <button
          type="button"
          onClick={() => setOffset((value) => Math.max(-30, value - 2))}
          className="rounded border border-[#323842] bg-[#2b2f36] px-2 py-1 text-[11px] text-[#9aa6b6] hover:text-[#d8e2ee]"
          aria-label="向左 2 px"
        >
          ←
        </button>
        <input
          type="range"
          min="-30"
          max="30"
          step="1"
          value={offset}
          onChange={(event) => setOffset(Number(event.target.value))}
          className="h-1.5 flex-1 accent-[#65a0f6]"
          aria-label="IHC 图像水平偏移（演示）"
        />
        <button
          type="button"
          onClick={() => setOffset((value) => Math.min(30, value + 2))}
          className="rounded border border-[#323842] bg-[#2b2f36] px-2 py-1 text-[11px] text-[#9aa6b6] hover:text-[#d8e2ee]"
          aria-label="向右 2 px"
        >
          →
        </button>
        <span className="w-10 shrink-0 text-right font-mono text-[9.5px] text-[#a9b6cb]">
          {offset >= 0 ? `+${offset}` : offset}
        </span>
      </div>
    </div>
  )
}

/* ---------------- 锚点配准 ---------------- */
function AnchorStep() {
  const landmarks = [
    [-42, -26],
    [44, 6],
    [-4, 40],
  ]
  const [picked, setPicked] = useState(null)
  const [matched, setMatched] = useState(false)
  const done = picked !== null && matched
  const reset = () => {
    setPicked(null)
    setMatched(false)
  }
  const panels = [
    { x: 6, cx: 152, tone: '#e8b7c8' },
    { x: 314, cx: 460, tone: '#d8b07a' },
  ]
  return (
    <div className="flex flex-col">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        在任一侧点一个明显结构，两侧会出现一对锚点；把另一侧锚点拖到同一结构，
        点“完成”应用偏移。先点一下下面 HE 或 IHC 侧的黄色圈：
      </p>
      <Canvas label="锚点配准演示">
        <rect x={6} y={10} width={292} height={124} fill="#1b1d22" />
        <rect x={314} y={10} width={292} height={124} fill="#1f1a18" />
        {panels.map((panel, pi) => (
          <g
            key={pi}
            style={{
              transform: done || pi === 0 ? 'translate(0px, 0px)' : 'translate(-24px, 12px)',
              transition: 'transform 0.45s ease-out',
            }}
          >
            <Tissue cx={panel.cx} cy={76} tone={panel.tone} />
            {landmarks.map(([dx, dy], li) => {
              const x = panel.cx + dx
              const y = 76 + dy
              const active = picked === li
              return (
                <g
                  key={li}
                  onClick={() => setPicked(li)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`锚点 ${li + 1}`}
                >
                  <ellipse cx={x} cy={y} rx={5} ry={4} fill="#5c4757" opacity="0.7" />
                  <circle
                    cx={x}
                    cy={y}
                    r={9}
                    fill="none"
                    stroke="#ffd166"
                    strokeOpacity={active ? 1 : 0.35}
                    strokeWidth={active ? 1.8 : 1}
                  />
                </g>
              )
            })}
          </g>
        ))}
        <PanelLabel x={16} tone="#a3bcd8">
          HE
        </PanelLabel>
        <PanelLabel x={324} tone="#d8b07c">
          IHC
        </PanelLabel>
        {picked !== null && (
          <line
            x1={152 + landmarks[picked][0]}
            y1={76 + landmarks[picked][1]}
            x2={460 + landmarks[picked][0] - (done ? 0 : 24)}
            y2={76 + landmarks[picked][1] + (done ? 0 : 12)}
            stroke="#ffd166"
            strokeDasharray="3 3"
            strokeWidth={1}
            opacity={0.6}
          />
        )}
      </Canvas>
      <div className="mt-2 flex items-center gap-2 px-1">
        {picked === null ? (
          <span className="text-[10px] text-[#8b96a5]">点任意黄色圆放置锚点</span>
        ) : done ? (
          <span className="flex items-center gap-1 text-[10px] text-[#6ee7b7]">
            <CheckCircle2 className="h-4 w-4" />
            两侧结构已对齐，偏移写入配准
          </span>
        ) : (
          <>
            <span className="rounded-md border border-[#5c4a2a] bg-[#3a2f1c] px-2 py-1 text-[10px] text-[#e8c47a]">
              锚点已放置
            </span>
            <span className="hidden text-[9.5px] text-[#8b96a5] sm:inline">
              实际中把另一侧锚点拖到同一结构
            </span>
            <button
              type="button"
              onClick={() => setMatched(true)}
              className="ml-auto rounded-md border border-[#2f5a4a] bg-[#1e3329] px-2.5 py-1.5 text-[10px] text-[#8ee6b6] hover:bg-[#25402c]"
            >
              完成锚点配准
            </button>
          </>
        )}
        <button
          type="button"
          onClick={reset}
          className={`${picked === null ? 'ml-auto' : ''} rounded-md border border-[#323842] bg-[#2b2f36] p-1.5 text-[#8b96a5] hover:text-[#d8e2ee]`}
          aria-label="重置演示"
          title="重置"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

/* ---------------- Mask 套索编辑 ---------------- */
function DrawStep() {
  const ref = useRef(null)
  const [points, setPoints] = useState([])
  const [drawing, setDrawing] = useState(false)
  const [done, setDone] = useState(false)
  const reset = () => {
    setPoints([])
    setDrawing(false)
    setDone(false)
  }
  const addPoint = (event) => {
    const svg = ref.current
    if (!svg) return
    const matrix = svg.getScreenCTM()
    if (!matrix) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    setPoints((current) => [...current, [Math.round(point.x), Math.round(point.y)]])
  }
  const finished = () => {
    if (points.length < 4) return
    const cx = 138
    const cy = 74
    const xs = points.map((point) => point[0])
    const ys = points.map((point) => point[1])
    const centerInside =
      Math.min(...xs) < cx &&
      Math.max(...xs) > cx &&
      Math.min(...ys) < cy &&
      Math.max(...ys) > cy
    setDone(centerInside)
    setDrawing(false)
  }
  return (
    <div className="flex flex-col">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        点 CaseStrip 的“Mask”，选“套索”，按住左键沿肿瘤边缘拖一圈，松开自动闭合并涂入 Mask。
        在这里沿虚线框选 HE 里的肿瘤：
      </p>
      <Canvas
        label="Mask 套索演示"
        svgRef={ref}
        style={{ cursor: 'crosshair' }}
        onPointerDown={(event) => {
          ref.current?.setPointerCapture?.(event.pointerId)
          if (done) return
          setPoints([])
          setDrawing(true)
          addPoint(event)
        }}
        onPointerMove={(event) => {
          if (drawing) addPoint(event)
        }}
        onPointerUp={finished}
      >
        <Tissue cx={138} cy={74} tone="#c48894" r={50} />
        <Tissue cx={470} cy={74} tone="#d3a07a" r={50} />
        {!done && !drawing && (
          <circle
            cx={138}
            cy={74}
            r={60}
            fill="none"
            stroke="#a78bfa"
            strokeDasharray="4 4"
            strokeOpacity={0.55}
          />
        )}
        {points.length > 1 && (
          <polyline
            points={points.map((point) => point.join(',')).join(' ')}
            fill="none"
            stroke={done ? '#6ee7b7' : '#a78bfa'}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        <PanelLabel x={16} tone="#a3bcd8">
          HE
        </PanelLabel>
        <PanelLabel x={348} tone="#d8b07c">
          IHC
        </PanelLabel>
        {done && (
          <text x={196} y={30} fill="#6ee7b7" fontSize={10} fontFamily="monospace">
            肿瘤已圈选
          </text>
        )}
      </Canvas>
      <div className="mt-2 flex items-center justify-between px-1">
        <span className={`text-[10px] ${done ? 'text-[#6ee7b7]' : 'text-[#8b96a5]'}`}>
          {done ? '完成！涂改会写入 Mask，可撤销 / 重做 / 导出。' : '在 HE 图里沿虚线拖一圈试试'}
        </span>
        <button
          type="button"
          onClick={reset}
          className="rounded-md border border-[#323842] bg-[#2b2f36] px-2 py-1 text-[9.5px] text-[#9aa6b6] hover:text-[#d8e2ee]"
        >
          重置
        </button>
      </div>
    </div>
  )
}

/* ---------------- 细胞核分级 ---------------- */
const GRADE_COLORS = ['#3b82f6', '#facc15', '#a78bfa', '#ef4444']
const GRADE_LABELS = ['阴', '弱', '中', '强']
function GradeStep() {
  const cells = useMemo(
    () =>
      Array.from({ length: 40 }, (_, index) => {
        const col = index % 10
        const row = Math.floor(index / 10)
        return [34 + col * 60 + (row % 2) * 5, 26 + row * 30]
      }),
    [],
  )
  const [active, setActive] = useState(3)
  const [grades, setGrades] = useState(() =>
    Object.fromEntries(
      cells.map((_, index) => [index, index % 11 === 0 ? 3 : index % 6 === 0 ? 2 : index % 4 === 0 ? 1 : 0]),
    ),
  )
  const counts = useMemo(() => {
    const map = { 0: 0, 1: 0, 2: 0, 3: 0 }
    Object.values(grades).forEach((grade) => {
      map[grade] = (map[grade] || 0) + 1
    })
    return map
  }, [grades])
  return (
    <div className="flex flex-col">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        选一个等级，然后点细胞核（可拖过多颗）赋级：阴=蓝、弱=黄、中=紫、强=红。
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {GRADE_LABELS.map((label, index) => (
          <button
            key={index}
            type="button"
            onClick={() => setActive(index)}
            aria-pressed={active === index}
            className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] transition-colors ${
              active === index
                ? 'border-white/25 bg-white/[0.07] text-[#e8ecf2]'
                : 'border-[#2f3642] text-[#8b96a5] hover:text-[#c8d2e0]'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: GRADE_COLORS[index] }} />
            {label}
            <span className="font-mono text-[8px] text-[#69748a]">{counts[index]}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setGrades(Object.fromEntries(cells.map((_, index) => [index, 0])))}
          className="rounded-md border border-[#323842] bg-[#2b2f36] px-2 py-1 text-[9.5px] text-[#8b96a5] hover:text-[#d8e2ee]"
        >
          全部重置
        </button>
      </div>
      <Canvas label="细胞核分级演示">
        {cells.map(([x, y], index) => (
          <ellipse
            key={index}
            cx={x}
            cy={y}
            rx={8}
            ry={7}
            fill={GRADE_COLORS[grades[index]]}
            fillOpacity={0.72}
            stroke={GRADE_COLORS[grades[index]]}
            strokeOpacity={0.95}
            strokeWidth={1.2}
            className="cursor-pointer"
            onClick={() => setGrades((current) => ({ ...current, [index]: active }))}
          />
        ))}
      </Canvas>
    </div>
  )
}

/* ---------------- 导出 ---------------- */
function ExportStep() {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[10px] leading-5 text-[#8b96a5]">
        顶栏“导出 GeoJSON”导出配准后的 IHC GeoJSON，文件名
        <code className="mx-1 rounded bg-[#262a30] px-1.5 py-[1px] font-mono text-[9px]">原名_registered.geojson</code>
        ，每个细胞核 Feature 带：
      </p>
      <div className="overflow-hidden rounded-md border border-[#2f3642] bg-[#1b1d22]">
        {[
          ['ihc_grade', '阴 / weak / moderate / strong'],
          ['ihc_grade_label', '中文等级名'],
          ['ihc_grade_color', '等级颜色'],
          ['ihc_grade_manual', '是否手动分级'],
          ['ihc_grade_auto', '是否由 DAB 阈值自动判阳'],
          ['ihc_dab_threshold', '导出时的 DAB 阈值'],
        ].map(([key, value]) => (
          <div
            key={key}
            className="flex items-center justify-between border-b border-[#262a30] px-3 py-1.5 last:border-b-0"
          >
            <code className="font-mono text-[9px] text-[#a9bbcf]">{key}</code>
            <span className="text-[9px] text-[#69748a]">{value}</span>
          </div>
        ))}
      </div>
      <pre className="overflow-auto rounded-md border border-[#2f3642] bg-[#15171b] p-3 font-mono text-[8.5px] leading-4 text-[#8b96a5]">
{`{
  "type": "Feature",
  "properties": {
    "ihc_grade": "strong",
    "ihc_grade_color": "#ef4444",
    "ihc_dab_threshold": 0.02
  }
}`}
      </pre>
      <p className="text-[9.5px] leading-4 text-[#8b96a5]">
        导入 Mask 的切片组可在 Mask 面板用套索 / 画笔 / 橡皮涂改，
        再点“导出 Mask”下载灰度二值 PNG（肿瘤 255 / 背景 0）。
      </p>
    </div>
  )
}

const DEMO_COMPONENTS = {
  import: ImportStep,
  layout: LayoutStep,
  align: AlignStep,
  anchor: AnchorStep,
  draw: DrawStep,
  grade: GradeStep,
  export: ExportStep,
}

export default function HelpSteps({ step, onStep }) {
  const [selected, setSelected] = useState(step || 'import')
  const active = selected
  const Demo = DEMO_COMPONENTS[active]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {STEPS.map((item) => {
          const Icon = item.icon
          const activeTab = item.key === active
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setSelected(item.key)
                onStep?.(item.key)
              }}
              aria-pressed={activeTab}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[9.5px] transition-colors ${
                activeTab
                  ? 'border-[#4c6280] bg-[#263447] text-[#dce8fb]'
                  : 'border-[#2f3642] bg-[#262a30] text-[#8b96a5] hover:text-[#c8d2e0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
              {item.title}
            </button>
          )
        })}
      </div>
      <div className="rounded-lg border border-[#2f3642] bg-[#22242a] p-3">
        <StepShell step={active}>{Demo && <Demo />}</StepShell>
      </div>
    </div>
  )
}
