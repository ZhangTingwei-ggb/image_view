import {
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Columns2,
  Crosshair,
  FolderPlus,
  Layers2,
  Link2,
  Loader2,
  PanelLeft,
  PanelTopClose,
  PanelTopOpen,
  PencilRuler,
  Scan,
  Unlink,
} from 'lucide-react'

const LAYOUTS = [
  { key: 'split', label: '2 View', title: '左右两张切片并排对比', icon: Columns2 },
  { key: 'overlay', label: '叠加', title: 'HE / IHC 图像叠加，可分别调整透明度', icon: Layers2 },
  { key: 'he-focus', label: 'HE 专注', short: 'HE', title: '只显示 HE 图像' },
  { key: 'ihc-focus', label: 'IHC 专注', short: 'IHC', title: '只显示 IHC 图像' },
]

function CaseName({ dataset, group }) {
  const complete = group.wsi || (group.he && group.ihc)
  const status = group.wsi
    ? 'WSI'
    : complete
      ? group.isManual ? '手动配对' : 'HE / IHC 已配对'
      : group.he ? '缺少 IHC' : '缺少 HE'
  const annotationCount = [group.heGeojson, group.ihcGeojson].filter(Boolean).length
  const description = [
    dataset.name,
    group.label,
    status,
    annotationCount ? `GeoJSON × ${annotationCount}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="top-case" title={description}>
      <span className={`bar-swatch ${complete ? 'bg-[#61d3a7]' : 'bg-[#e4b577]'}`} />
      <span className="hidden max-w-[35%] truncate text-[#929dac] 2xl:block">{dataset.name}</span>
      <ChevronRight className="hidden h-3 w-3 shrink-0 text-[#66717f] 2xl:block" />
      <span className="truncate font-medium text-[#d8dfe8]">{group.label}</span>
      {(group.wsi || !complete || group.isManual) && (
        <span className={`shrink-0 ${complete ? 'text-[#7ed3ac]' : 'text-[#e4b577]'}`}>
          {status}
        </span>
      )}
    </div>
  )
}

function LayoutPicker({ value, onChange }) {
  return (
    <>
      <div className="bar-group top-layouts" role="group" aria-label="视图布局">
        {LAYOUTS.map(({ key, label, short, title, icon: Icon }) => (
          <button
            key={key}
            type="button"
            className="bar-button"
            onClick={() => onChange(key)}
            aria-pressed={value === key}
            aria-label={label}
            title={title}
          >
            {Icon ? <Icon /> : <span className="top-short-label">{short}</span>}
            <span className="top-full-label">{label}</span>
          </button>
        ))}
      </div>
      <label className="top-layout-menu">
        <select aria-label="视图布局" value={value} onChange={(event) => onChange(event.target.value)}>
          {LAYOUTS.map(({ key, label }) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1 h-3 w-3" />
      </label>
    </>
  )
}

function ModePicker({ group, hasIhcAnnotation, activeMode, onToggleMode, gradedCount }) {
  const modes = [
    {
      key: 'registration',
      label: '配准',
      icon: Crosshair,
      disabled: !group.ihc && !hasIhcAnnotation,
      title: '微调 IHC 图像或标测、锚点配准',
      unavailable: '当前切片组没有可微调的 IHC 内容',
    },
    {
      key: 'annotation',
      label: '标注',
      icon: PencilRuler,
      disabled: !group.ihc && !hasIhcAnnotation,
      title: '细胞核分级、DAB 阈值与 GeoJSON 导出',
      unavailable: '标注需要 IHC 图像或 IHC GeoJSON',
    },
    {
      key: 'mask',
      label: 'Mask',
      icon: Scan,
      disabled: !group.mask,
      title: 'Mask 分类、涂改与导出',
      unavailable: '当前切片组没有 Mask 图片',
    },
  ]
  return (
    <div className="bar-group top-modes" role="group" aria-label="工作模式">
      {modes.map(({ key, label, icon: Icon, disabled, title, unavailable }) => {
        const active = activeMode === key
        return (
          <button
            key={key}
            type="button"
            className="bar-button"
            onClick={() => onToggleMode(key)}
            disabled={disabled}
            aria-pressed={active}
            aria-expanded={active}
            aria-controls={active ? 'case-toolbar' : undefined}
            aria-label={label}
            title={disabled ? unavailable : active ? `收起${label}工具栏` : title}
          >
            <Icon />
            {label}
            {key === 'annotation' && gradedCount > 0 && (
              <span className="hidden font-mono text-[#abc8f4] lg:inline">{gradedCount}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default function TopBar({
  syncEnabled,
  onToggleSync,
  viewLayout,
  onChangeViewLayout,
  onImport,
  isImporting,
  onToggleSidebar,
  onOpenHelp,
  topBarState,
  onCycleTopBar,
  dataset,
  selectedGroup,
  wsiMode,
  activeMode,
  onToggleMode,
  hasIhcAnnotation,
  gradedCount,
}) {
  const compact = topBarState === 'compact'
  const showControls = selectedGroup && !wsiMode
  const split = viewLayout === 'split'
  return (
    <header className={`workspace-topbar ${compact ? 'is-compact' : ''}`}>
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-[960px]:hidden">
          <button
            type="button"
            className="bar-button bar-icon"
            onClick={onToggleSidebar}
            aria-label="显示或隐藏文件目录"
            title="文件目录"
          >
            <PanelLeft />
          </button>
        </div>
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          className="hidden h-7 w-7 shrink-0 sm:block"
          alt="PathoAlign"
        />
        <span className="hidden text-[14px] font-semibold tracking-wide text-[#eef2f8] xl:block">
          PathoAlign
        </span>
        {selectedGroup && <CaseName dataset={dataset} group={selectedGroup} />}
      </div>

      {showControls && (
        <div className="top-controls">
          <LayoutPicker value={viewLayout} onChange={onChangeViewLayout} />
          <button
            type="button"
            role="switch"
            className="bar-button"
            aria-checked={split && syncEnabled}
            aria-label="切换双屏联动"
            onClick={onToggleSync}
            disabled={!split}
            title={split ? '同步双侧视图的缩放与平移' : '双屏联动仅适用于 2 View'}
          >
            {split && syncEnabled ? <Link2 /> : <Unlink />}
            <span className="top-full-label">双屏联动</span>
          </button>
          <span className="bar-divider" />
          <ModePicker
            group={selectedGroup}
            hasIhcAnnotation={hasIhcAnnotation}
            activeMode={activeMode}
            onToggleMode={onToggleMode}
            gradedCount={gradedCount}
          />
        </div>
      )}

      <div className="top-actions">
        <button
          type="button"
          className="bar-button bar-import"
          onClick={onImport}
          disabled={isImporting}
          aria-label="导入 HE / IHC 数据"
          title="导入 HE / IHC 图像、标注或 IHC_YOLO WSI 目录"
        >
          {isImporting ? <Loader2 className="animate-spin" /> : <FolderPlus />}
          <span className="top-full-label">{isImporting ? '正在导入' : '导入数据'}</span>
        </button>
        <button
          type="button"
          className="bar-button"
          onClick={onOpenHelp}
          aria-label="打开使用教程"
          title="使用教程"
        >
          <CircleHelp />
          <span className="top-full-label">帮助</span>
        </button>
        <button
          type="button"
          className="bar-button bar-icon top-density"
          onClick={onCycleTopBar}
          aria-label="切换顶栏：完整 / 精简"
          title={compact ? '展开顶栏文字' : '精简顶栏'}
        >
          {compact ? <PanelTopOpen /> : <PanelTopClose />}
        </button>
      </div>
    </header>
  )
}
