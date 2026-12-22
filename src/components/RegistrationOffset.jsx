import { Move3d, RotateCcw } from 'lucide-react'
import { formatSigned } from '../utils/slideView'

export default function RegistrationOffset({ target, offset, onReset }) {
  const image = target === 'image'
  const label = image ? 'IHC 图像偏移' : 'IHC 标测偏移'
  return (
    <div
      role="group"
      aria-label={label}
      className={`absolute right-3 top-3 z-[680] flex items-center gap-2 rounded-md border px-2 py-1.5 shadow-md backdrop-blur-md sm:px-2.5 ${
        image ? 'border-[#385b84]/80 bg-[#17212b]/92' : 'border-[#315b4d]/80 bg-[#17241f]/90'
      }`}
    >
      <Move3d
        className={`hidden h-3.5 w-3.5 sm:block ${image ? 'text-[#78b8f0]' : 'text-[#70d8b0]'}`}
        strokeWidth={1.7}
      />
      <span className="hidden text-[9px] font-medium tracking-[0.03em] text-[#9bb1c4] sm:inline">
        {label}
      </span>
      <span className="flex flex-col whitespace-nowrap font-mono text-[9.5px] text-[#d2e4e0] sm:flex-row sm:items-center sm:gap-1.5">
        <span>X {formatSigned(offset.x)}</span>
        <span className="hidden h-2.5 w-px bg-white/10 sm:block" />
        <span>Y {formatSigned(offset.y)}</span>
      </span>
      {(offset.x !== 0 || offset.y !== 0) && (
        <button
          type="button"
          onClick={onReset}
          title="将当前偏移归零"
          aria-label="将当前偏移归零"
          className="flex h-5 w-5 items-center justify-center rounded text-[#8ca6b9] hover:bg-white/[0.07] hover:text-[#d4ebe1]"
        >
          <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
        </button>
      )}
    </div>
  )
}
