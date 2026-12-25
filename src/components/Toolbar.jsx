import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Redo2, Trash2, Undo2, X } from 'lucide-react'

const MODE_LABELS = { registration: '配准', annotation: '标注', mask: 'Mask' }

export default function Toolbar({ mode, onClose, children }) {
  const areaRef = useRef(null)
  const scrollRef = useRef(null)
  const trackRef = useRef(null)
  const [overflow, setOverflow] = useState(false)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)
  const label = MODE_LABELS[mode]

  useLayoutEffect(() => {
    const area = areaRef.current
    const scroller = scrollRef.current
    const track = trackRef.current
    const measure = () => {
      // Compare against the entire available row, including both arrow slots.
      // The arrows themselves must not keep the row in its overflow state.
      setOverflow(track.scrollWidth > area.clientWidth)
      setAtStart(scroller.scrollLeft <= 1)
      setAtEnd(scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1)
    }
    const handleWheel = (event) => {
      if (event.ctrlKey || event.metaKey || event.deltaX || !event.deltaY) return
      if (scroller.scrollWidth <= scroller.clientWidth) return
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroller.clientWidth : 1
      event.preventDefault()
      scroller.scrollBy({ left: event.deltaY * unit, behavior: 'instant' })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    observer.observe(scroller)
    observer.observe(track)
    scroller.addEventListener('scroll', measure)
    scroller.addEventListener('wheel', handleWheel, { passive: false })
    measure()
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', measure)
      scroller.removeEventListener('wheel', handleWheel)
    }
  }, [])

  const scrollByPage = (direction) => {
    const scroller = scrollRef.current
    scroller.scrollBy({
      left: direction * scroller.clientWidth * 0.8,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }

  return (
    <div
      role="toolbar"
      id="case-toolbar"
      aria-label={`${label}工具栏`}
      className={`workspace-toolbar ${mode}-toolbar`}
    >
      <div ref={areaRef} className="flex min-w-0 flex-1 items-center">
        {overflow && (
          <button
            type="button"
            className="bar-button bar-icon"
            aria-label="向左滚动工具栏"
            title="向左滚动工具栏"
            disabled={atStart}
            onClick={() => scrollByPage(-1)}
          >
            <ChevronLeft />
          </button>
        )}
        <div ref={scrollRef} className="toolbar-scroll">
          <div ref={trackRef} className="toolbar-track">
            {children}
          </div>
        </div>
        {overflow && (
          <button
            type="button"
            className="bar-button bar-icon"
            aria-label="向右滚动工具栏"
            title="向右滚动工具栏"
            disabled={atEnd}
            onClick={() => scrollByPage(1)}
          >
            <ChevronRight />
          </button>
        )}
      </div>
      <span className="bar-divider" />
      <button
        type="button"
        className="bar-button bar-icon"
        onClick={onClose}
        title={`收起${label}工具栏`}
        aria-label={`收起${label}工具栏`}
      >
        <X />
      </button>
    </div>
  )
}

export function ToolPicker({ label, items, value, onChange, disabled = false }) {
  return (
    <div role="group" aria-label={label} className="bar-group">
      {items.map(({ key, label: name, icon: Icon, color, shortcut, title, disabled: unavailable }) => (
        <button
          key={key}
          type="button"
          className="bar-button"
          disabled={disabled || unavailable}
          aria-pressed={value === key}
          aria-keyshortcuts={shortcut}
          onClick={() => onChange(key)}
          title={title}
        >
          {Icon && <Icon />}
          {color && <span className="bar-swatch" style={{ backgroundColor: color }} />}
          {name}
          {shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}
        </button>
      ))}
    </div>
  )
}

export function ToolbarSlider({
  label, ariaLabel, title, min = 0, max, step, value, displayValue, onChange, disabled = false,
  onKeyDown, keepFocus = false,
}) {
  return (
    <label className="toolbar-slider" title={title}>
      {label}
      <input
        type="range"
        className="opacity-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        aria-valuetext={displayValue}
        onChange={(event) => onChange(Number(event.target.value))}
        onKeyDown={onKeyDown}
        // Return arrow keys to the workspace after a drag. Tab still focuses the slider.
        onPointerUp={keepFocus ? undefined : (event) => event.currentTarget.blur()}
        disabled={disabled}
        style={{ '--progress': `${((value - min) / (max - min)) * 100}%` }}
      />
      <span className="bar-value">{displayValue}</span>
    </label>
  )
}

export function EditHistory({
  label, canUndo, canRedo, onUndo, onRedo, onClear, clearLabel, clearTitle, count,
}) {
  return (
    <div role="group" aria-label={`${label}历史`} className="bar-group ml-auto">
      <button
        type="button"
        className="bar-button bar-icon"
        onClick={onUndo}
        disabled={!canUndo}
        title="撤销（Ctrl+Z）"
        aria-label={`撤销${label}`}
      >
        <Undo2 />
      </button>
      <button
        type="button"
        className="bar-button bar-icon"
        onClick={onRedo}
        disabled={!canRedo}
        title="重做（Ctrl+Shift+Z）"
        aria-label={`重做${label}`}
      >
        <Redo2 />
      </button>
      <span className="bar-divider" />
      <button
        type="button"
        className="bar-button bar-clear"
        onClick={onClear}
        disabled={!count}
        title={clearTitle}
        aria-label={clearLabel}
      >
        <Trash2 />
        {clearLabel}
        {count > 0 && <span className="bar-value">{count}</span>}
      </button>
    </div>
  )
}
