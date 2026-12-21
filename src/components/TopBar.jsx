import {
  AlertTriangle,
  ChevronRight,
  CircleHelp,
  Download,
  FolderPlus,
  FolderTree,
  Link2,
  Loader2,
  PanelLeft,
  PanelTopClose,
  Unlink,
} from 'lucide-react'

function BrandMark() {
  return (
    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[11px] border border-[#4e7fe9]/50 bg-gradient-to-br from-[#3568dc] to-[#1d3672] shadow-[0_5px_18px_rgba(25,61,139,0.45)]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_15%,rgba(255,255,255,0.24),transparent_45%)]" />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="relative h-[21px] w-[21px] text-white"
        aria-hidden="true"
      >
        <rect
          x="4.25"
          y="4.25"
          width="10.1"
          height="14.5"
          rx="2.15"
          stroke="currentColor"
          strokeWidth="1.3"
          opacity="0.75"
        />
        <rect
          x="9.6"
          y="7.4"
          width="10.15"
          height="12.35"
          rx="2.15"
          fill="#1a346f"
          fillOpacity="0.45"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <path
          d="M12.45 12.1h4.45m-2.22-2.23v4.46"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <circle cx="17.95" cy="7.05" r="1.5" fill="#6ee7b7" />
      </svg>
    </div>
  )
}

export default function TopBar({
  syncEnabled,
  onToggleSync,
  viewLayout = 'split',
  onChangeViewLayout,
  onImport,
  onExport,
  canExport,
  isImporting,
  exportFileName,
  onToggleSidebar,
  onOpenHelp,
  topBarState = 'full',
  onCycleTopBar = () => {},
  dataset = null,
  selectedGroup = null,
  wsiMode = false,
}) {
  const compact = topBarState === 'compact'
  const exportTitle = canExport
    ? `下载当前 IHC 配准后的 GeoJSON${exportFileName ? `：${exportFileName}` : ''}`
    : '当前病例没有可导出的 IHC GeoJSON 标注'
  const groupComplete = Boolean(
    selectedGroup?.wsi || (selectedGroup?.he && selectedGroup?.ihc),
  )
  const annotationCount = [selectedGroup?.heGeojson, selectedGroup?.ihcGeojson].filter(Boolean).length

  return (
    <header className={`relative z-30 flex shrink-0 items-stretch border-b border-[#354257] bg-[#252629] transition-[height] duration-[160ms] ease-out motion-reduce:transition-none ${
      compact ? 'h-11' : 'h-16'
    }`}>
      <div className={`flex shrink-0 items-center gap-2.5 border-r border-[#354257] px-3 sm:gap-3 min-[960px]:w-[300px] min-[960px]:px-4 ${compact ? 'py-1' : ''}`}>
        <button
          type="button"
          onClick={onToggleSidebar}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#3d424b] bg-[#2c2e33] text-[#8f98a4] transition-colors hover:border-[#536581] hover:text-[#d2dded] min-[960px]:hidden"
          aria-label="显示或隐藏文件目录"
          title="文件目录"
        >
          <PanelLeft className="h-4 w-4" strokeWidth={1.7} />
        </button>
        <BrandMark />
        {!compact && (
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[15px] font-semibold tracking-[0.02em] text-[#f0f2f5]">
              PathoAlign
            </span>
            <span className="hidden font-mono text-[9px] uppercase tracking-[0.18em] text-[#6f7d96] sm:inline">
              lab
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10px] tracking-[0.08em] text-[#89909b]">
            HE / IHC 智能切片配准
          </p>
        </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-4 2xl:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={`${wsiMode ? 'hidden' : 'flex'} items-center gap-2`}>
            {!compact && (
              <span className="hidden text-[10px] uppercase tracking-[0.12em] text-[#717985] xl:inline">
                视图布局
              </span>
            )}
            <div
              role="group"
              aria-label="视图布局"
              className="flex h-8 items-center gap-0.5 rounded-md border border-[#41464f] bg-[#2c2e33] p-0.5"
            >
              <button
                type="button"
                onClick={() => onChangeViewLayout?.('split')}
                aria-pressed={viewLayout === 'split'}
                title="左右两张切片并排对比"
                className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] transition-colors ${
                  viewLayout === 'split'
                    ? 'bg-[#3b4557] text-[#dbe6f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#8a919c] hover:text-[#c2ccda]'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="1.5"
                    y="2.5"
                    width="5.4"
                    height="11"
                    rx="1"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                  <rect
                    x="9.1"
                    y="2.5"
                    width="5.4"
                    height="11"
                    rx="1"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                </svg>
                {!compact && '2 View'}
              </button>
              <button
                type="button"
                onClick={() => onChangeViewLayout?.('overlay')}
                aria-pressed={viewLayout === 'overlay'}
                title="HE / IHC 图像叠加，可分别调整透明度"
                className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] transition-colors ${
                  viewLayout === 'overlay'
                    ? 'bg-[#3b4557] text-[#dbe6f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#8a919c] hover:text-[#c2ccda]'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="2.2"
                    y="2.8"
                    width="8.2"
                    height="10.4"
                    rx="1.2"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                  <rect
                    x="5.6"
                    y="4.6"
                    width="8.2"
                    height="10.4"
                    rx="1.2"
                    fill="rgba(101,230,178,0.18)"
                    stroke="currentColor"
                    strokeWidth="1.2"
                  />
                </svg>
                {!compact && '叠加'}
              </button>
              <button
                type="button"
                onClick={() => onChangeViewLayout?.('he-focus')}
                aria-pressed={viewLayout === 'he-focus'}
                title="只显示 HE 图像"
                className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] transition-colors ${
                  viewLayout === 'he-focus'
                    ? 'bg-[#3b4557] text-[#dbe6f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#8a919c] hover:text-[#c2ccda]'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="1.8"
                    y="1.8"
                    width="12.4"
                    height="12.4"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.25"
                  />
                  <circle cx="8" cy="7.3" r="1.7" fill="#ffea00" />
                  <circle cx="5.9" cy="5.8" r="0.8" fill="#ffea00" fillOpacity="0.75" />
                  <circle cx="10.7" cy="10.5" r="0.8" fill="#ffea00" fillOpacity="0.75" />
                </svg>
                {!compact && 'HE 专注'}
              </button>
              <button
                type="button"
                onClick={() => onChangeViewLayout?.('ihc-focus')}
                aria-pressed={viewLayout === 'ihc-focus'}
                title="只显示 IHC 图像"
                className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] transition-colors ${
                  viewLayout === 'ihc-focus'
                    ? 'bg-[#3b4557] text-[#dbe6f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#8a919c] hover:text-[#c2ccda]'
                }`}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="1.8"
                    y="1.8"
                    width="12.4"
                    height="12.4"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.25"
                  />
                  <circle cx="8" cy="7.3" r="1.7" fill="#65e6b2" />
                  <circle cx="5.9" cy="5.8" r="0.8" fill="#65e6b2" fillOpacity="0.7" />
                  <circle cx="10.7" cy="10.5" r="0.8" fill="#65e6b2" fillOpacity="0.7" />
                </svg>
                {!compact && 'IHC 专注'}
              </button>
            </div>
          </div>

          {!wsiMode && viewLayout === 'split' && (
            <>
              <span className="hidden h-4 w-px bg-[#3b3e45] xl:block" />

              <button
                type="button"
                role="switch"
                aria-checked={syncEnabled}
                aria-label="切换双屏联动"
                onClick={onToggleSync}
                title="同步双侧视图的缩放与平移"
                className={`group flex h-8 items-center gap-2 rounded-md border px-2.5 transition-all ${
                  syncEnabled
                    ? 'border-[#3961ad]/60 bg-[#263752]/55 text-[#b7ceff]'
                    : 'border-[#41464f] bg-[#2b2d31] text-[#8a919c] hover:border-[#525863]'
                }`}
              >
                {syncEnabled ? (
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                ) : (
                  <Unlink className="h-3.5 w-3.5" strokeWidth={1.8} />
                )}
                {!compact && (
                  <span className="hidden whitespace-nowrap text-[11px] font-medium md:inline">
                    双屏联动
                  </span>
                )}
                <span
                  className={`relative ml-0.5 inline-block h-4 w-[30px] shrink-0 rounded-full transition-colors ${
                    syncEnabled ? 'bg-[#4f7df3]' : 'bg-[#474b53]'
                  }`}
                  aria-hidden="true"
                >
                  <span
                    className={`absolute left-[2px] top-[2px] h-3 w-3 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-transform duration-150 ${
                      syncEnabled ? 'translate-x-[14px]' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

            </>
          )}

          {selectedGroup && (
            <div className="hidden min-w-0 items-center gap-1.5 lg:flex">
              <span className="hidden h-4 w-px bg-[#3b3e45] xl:block" />
              <span className="flex h-8 min-w-0 items-center gap-1.5 rounded-md border border-[#333a43] bg-[#282b30] px-2">
                <FolderTree className="h-3.5 w-3.5 shrink-0 text-[#657b9f]" />
                <span
                  className="hidden max-w-[160px] truncate text-[10px] text-[#767e89] 2xl:inline"
                  title={dataset?.name}
                >
                  {dataset?.name}
                </span>
                <ChevronRight className="hidden h-3 w-3 shrink-0 text-[#565d67] 2xl:block" />
                <span
                  className="max-w-[180px] truncate text-[11px] font-medium text-[#d7dce4]"
                  title={selectedGroup?.fullLabel || selectedGroup?.label}
                >
                  {selectedGroup?.label}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-[2px] font-mono text-[7.5px] uppercase tracking-[0.05em] ${
                    groupComplete
                      ? 'border-[#315842]/65 bg-[#1d362b]/55 text-[#7ed3ac]'
                      : 'border-[#655033]/70 bg-[#352b1d]/55 text-[#cda66d]'
                  }`}
                  title={
                    selectedGroup?.wsi
                      ? 'IHC_YOLO WSI'
                      : groupComplete
                        ? 'HE / IHC 已成对匹配'
                        : !selectedGroup?.he
                          ? '当前切片组缺少 HE 切片'
                          : '当前切片组缺少 IHC 切片'
                  }
                >
                  {selectedGroup.wsi ? (
                    'WSI'
                  ) : selectedGroup.isManual ? (
                    '手动'
                  ) : groupComplete ? (
                    '配对'
                  ) : (
                    <AlertTriangle className="h-2.5 w-2.5" />
                  )}
                </span>
                {annotationCount > 0 && (
                  <span className="hidden shrink-0 items-center gap-1 rounded border border-[#294d40]/60 bg-[#1c3029]/45 px-1.5 py-[2px] font-mono text-[7.5px] uppercase tracking-[0.04em] text-[#76c7a6] xl:inline-flex">
                    GEOJSON{annotationCount > 1 ? ` ×${annotationCount}` : ''}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onImport}
            disabled={isImporting}
            aria-label="导入 HE / IHC 数据"
            title="导入 HE / IHC 图像与 GeoJSON：四个目录、四个文件或直接拖入"
            className="flex h-9 items-center gap-2 rounded-lg border border-[#47536a] bg-[#2d323b] px-2.5 text-[12px] font-medium text-[#d7dde7] shadow-sm transition-all hover:border-[#5b7fc2] hover:bg-[#343b47] disabled:cursor-wait disabled:opacity-60 sm:px-3"
          >
            {isImporting ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#8eb5ff]" />
            ) : (
              <FolderPlus className="h-4 w-4 text-[#84aaf7]" strokeWidth={1.8} />
            )}
            {!compact && (
              <span className="hidden sm:inline">
                {isImporting ? '正在导入' : '导入数据'}
              </span>
            )}
          </button>

          {!wsiMode && (
            <button
              type="button"
              onClick={onExport}
              disabled={!canExport}
              title={exportTitle}
              aria-label="导出配准后的 GeoJSON"
              className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-[12px] font-medium transition-all sm:px-3 ${
                canExport
                  ? 'border-[#6b95ff]/30 bg-[#4f7df3] text-white shadow-[0_4px_16px_rgba(56,100,220,0.24)] hover:border-[#89abff]/50 hover:bg-[#5d89f7]'
                  : 'cursor-not-allowed border-[#42464e] bg-[#303237] text-[#707680]'
              }`}
            >
              <Download className="h-4 w-4" strokeWidth={1.8} />
              {!compact && <span className="hidden sm:inline">导出 GeoJSON</span>}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="打开使用教程"
            title="使用教程"
            className="ml-0.5 flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#47536a] bg-[#2d323b] px-2 text-[#b8cfe9] shadow-sm transition-all hover:border-[#5b7fc2] hover:bg-[#343b47] hover:text-[#dde9f8] sm:px-2.5"
          >
            <CircleHelp className="h-4 w-4" strokeWidth={1.8} />
            {!compact && (
              <span className="hidden text-[12px] font-medium sm:inline">帮助</span>
            )}
          </button>

          <button
            type="button"
            onClick={onCycleTopBar}
            aria-label="切换顶栏：完整 / 仅图标"
            title="切换顶栏：完整 / 仅图标"
            className="ml-0.5 flex h-9 w-8 items-center justify-center rounded-lg border border-[#47536a] bg-[#2d323b] text-[#8fa2c8] transition-colors hover:border-[#5b7fc2] hover:text-[#dde9f8]"
          >
            <PanelTopClose className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </header>
  )
}
