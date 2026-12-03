import { useEffect, useState } from 'react'

import {
  AlertTriangle,
  Check,
  Crosshair,
  Layers3,
  Loader2,
  Move3d,
  PencilRuler,
  RotateCcw,
  Scan,
  X,
} from 'lucide-react'

function formatSigned(value) {
  return `${value >= 0 ? '+' : ''}${value}`
}

export default function CaseStrip({
  selectedGroup,
  annotation,
  annotationLoading,
  annotationError,
  annotationOffset,
  imageOffset,
  alignTarget,
  hasIhcImage,
  hasIhcAnnotation,
  onSelectAlignTarget,
  onResetOffset,
  anchorMode,
  anchorPair,
  onToggleAnchorMode,
  onFinishAnchor,
  onCancelAnchor,
  anchorsDisabled = false,
  annotationMode = false,
  onToggleAnnotationMode,
  manualAnnotationCount = 0,
  registrationOpen = false,
  onToggleRegistration,
  maskAvailable = false,
  maskMode = false,
  onToggleMaskMode,
  toolbar = null,
}) {
  const hasGeojson = Boolean(annotation?.geojson)
  const geojsonError = Boolean(annotationError || annotation?.error)
  const complete = Boolean(selectedGroup?.he && selectedGroup?.ihc)
  const activeOffset = alignTarget === 'annotation' ? annotationOffset : imageOffset
  const canNudge = hasIhcImage || hasIhcAnnotation
  const [displayToolbar, setDisplayToolbar] = useState(toolbar)

  // Keep the outgoing panel mounted for one transition so it can shrink away
  // instead of disappearing instantly.
  useEffect(() => {
    if (toolbar) {
      setDisplayToolbar(toolbar)
      return undefined
    }
    const timer = window.setTimeout(() => setDisplayToolbar(null), 170)
    return () => window.clearTimeout(timer)
  }, [toolbar])

  const expanded = registrationOpen || Boolean(toolbar)

  return (
    <div className="flex h-[44px] shrink-0 items-center gap-2 border-b border-[#354257] bg-[#202124] px-4">
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleRegistration}
          disabled={!canNudge}
          aria-pressed={registrationOpen}
          title={
            !canNudge
              ? '当前切片组没有可微调的 IHC 内容'
              : registrationOpen
                ? '收起配准：微调目标 / 锚点 / 偏移'
                : '展开配准：微调目标 / 锚点配准 / 偏移'
          }
          className={`flex h-[26px] shrink-0 items-center gap-1.5 rounded-md border px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
            registrationOpen
              ? 'border-[#8a6430]/80 bg-[#4a3517]/85 text-[#f0c987]'
              : 'border-[#394552] bg-[#252a30] text-[#8ca0ba] hover:border-[#4c6280] hover:text-[#c8d8ee]'
          }`}
        >
          <Crosshair className="h-3 w-3" strokeWidth={1.8} />
          配准
        </button>
        <div className="flex h-[26px] shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleAnnotationMode}
            disabled={!selectedGroup?.ihc}
            title={
              selectedGroup?.ihc
                ? '标注：浏览 / 细胞核 IHC 分级 / DAB 阈值'
                : '标注需要该切片组包含 IHC 图像'
            }
            className={`flex h-[26px] items-center gap-1.5 rounded-md border px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              annotationMode
                ? 'border-[#6d5bd0]/80 bg-[#2f2749]/90 text-[#c9bdf5]'
                : 'border-[#394552] bg-[#252a30] text-[#8ca0ba] hover:border-[#4c6280] hover:text-[#c8d8ee]'
            }`}
          >
            <PencilRuler className="h-3 w-3" strokeWidth={1.8} />
            标注
            {manualAnnotationCount > 0 && (
              <span className="rounded bg-white/[0.08] px-1 py-[1px] text-[8px] text-[#c9d3e2]">
                {manualAnnotationCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMaskMode}
            disabled={!maskAvailable}
            aria-pressed={maskMode}
            title={
              maskAvailable
                ? 'Mask：显示 / 隐藏、透明度与套索 / 画笔 / 橡皮编辑'
                : '当前切片组没有 Mask 图片'
            }
            className={`flex h-[26px] items-center gap-1.5 rounded-md border px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              maskMode
                ? 'border-[#4c6280]/80 bg-[#283443]/90 text-[#c8d8ee]'
                : 'border-[#394552] bg-[#252a30] text-[#8ca0ba] hover:border-[#4c6280] hover:text-[#c8d8ee]'
            }`}
          >
            <Scan className="h-3 w-3" strokeWidth={1.8} />
            Mask
          </button>
        </div>
      </div>
      <div
        className={`case-expansion flex min-w-0 flex-1 items-center gap-2 overflow-x-auto transition-[max-width,opacity] duration-[160ms] ease-out motion-reduce:transition-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          expanded
            ? 'max-w-[1600px] opacity-100'
            : 'pointer-events-none max-w-0 opacity-0'
        }`}
      >
        {registrationOpen && canNudge && (
          <>
            <div className="flex h-[26px] overflow-hidden rounded-md border border-[#394552] bg-[#252a30]">
              <button
                type="button"
                onClick={() => onSelectAlignTarget('image')}
                disabled={!hasIhcImage}
                title="微调 IHC 图像位置"
                className={`flex items-center gap-1 px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                  alignTarget === 'image'
                    ? 'bg-[#284f7d]/80 text-[#b7d8fa]'
                    : 'text-[#7e8b9c] hover:bg-white/[0.04] hover:text-[#c9d6e6]'
                }`}
              >
                <Move3d className="h-3 w-3" strokeWidth={1.8} />
                图像
                {imageOffset.x !== 0 || imageOffset.y !== 0 ? (
                  <span className="h-1 w-1 rounded-full bg-[#74b6f5]" />
                ) : null}
              </button>
              <button
                type="button"
                onClick={() => onSelectAlignTarget('annotation')}
                disabled={!hasIhcAnnotation}
                title={
                  geojsonError
                    ? annotationError || annotation?.error
                    : '微调 IHC GeoJSON 标测位置'
                }
                className={`flex items-center gap-1 border-l border-[#394552] px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                  alignTarget === 'annotation'
                    ? 'bg-[#204b3b]/80 text-[#a8e4ca]'
                    : 'text-[#7e8b9c] hover:bg-white/[0.04] hover:text-[#c9d6e6]'
                }`}
              >
                {annotationLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : geojsonError ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <Layers3 className="h-3 w-3" strokeWidth={1.8} />
                )}
                标测
                {annotationOffset.x !== 0 || annotationOffset.y !== 0 ? (
                  <span className="h-1 w-1 rounded-full bg-[#63d4a6]" />
                ) : null}
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleAnchorMode}
              disabled={!complete || anchorsDisabled}
              title={
                anchorsDisabled
                  ? annotationMode
                    ? '标注模式下不支持锚点配准，请先退出标注'
                    : '叠加视图不支持锚点配准，请切换到 2 View'
                  : complete
                    ? '锚点配准：在任一切片放置锚点，再拖动另一侧锚点对齐'
                    : '需要同时具备 HE 与 IHC 切片才能使用锚点配准'
              }
              className={`flex h-[26px] items-center gap-1.5 rounded-md border px-2 font-mono text-[8.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                anchorMode
                  ? 'border-[#8a6430]/80 bg-[#4a3517]/85 text-[#f0c987]'
                  : 'border-[#394552] bg-[#252a30] text-[#8ca0ba] hover:border-[#4c6280] hover:text-[#c8d8ee]'
              }`}
            >
              <Crosshair className="h-3 w-3" strokeWidth={1.8} />
              锚点
            </button>

            {anchorMode && (
              <div className="flex h-[26px] overflow-hidden rounded-md border border-[#8a6430]/70 bg-[#332612]/80">
                <button
                  type="button"
                  onClick={onFinishAnchor}
                  disabled={!anchorPair}
                  title="按两个锚点的偏移量移动 IHC 标测"
                  className="flex items-center gap-1 px-2 font-mono text-[8.5px] text-[#f0d19a] transition-colors hover:bg-[#5a411c]/80 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check className="h-3 w-3" strokeWidth={2} />
                  完成
                </button>
                <button
                  type="button"
                  onClick={onCancelAnchor}
                  title="取消锚点配准（Esc）"
                  className="flex items-center gap-1 border-l border-[#8a6430]/50 px-2 font-mono text-[8.5px] text-[#c9ad82] transition-colors hover:bg-[#4a3517]/80"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                  取消
                </button>
              </div>
            )}

            <div className="flex h-[26px] items-center overflow-hidden rounded-md border border-[#394047] bg-[#25272a]">
              <span className="border-r border-[#3b4047] px-2 font-mono text-[7.5px] uppercase tracking-[0.08em] text-[#6f7884]">
                offset
              </span>
              <span className="px-2 font-mono text-[9px] text-[#b9c3cf]">
                X {formatSigned(activeOffset.x)}
              </span>
              <span className="h-3 w-px bg-[#3b4047]" />
              <span className="px-2 font-mono text-[9px] text-[#b9c3cf]">
                Y {formatSigned(activeOffset.y)}
              </span>
              <button
                type="button"
                onClick={onResetOffset}
                disabled={activeOffset.x === 0 && activeOffset.y === 0}
                className="flex h-full w-7 items-center justify-center border-l border-[#3b4047] text-[#728091] transition-colors hover:bg-white/[0.05] hover:text-[#cfd7e2] disabled:cursor-default disabled:text-[#4e545c] disabled:hover:bg-transparent"
                title={`重置${alignTarget === 'image' ? '图像' : '标测'}偏移`}
                aria-label="重置当前偏移"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
              </button>
            </div>
          </>
        )}

        {displayToolbar}
      </div>
    </div>
  )
}
