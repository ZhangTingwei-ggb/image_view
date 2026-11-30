import { useEffect, useState } from 'react'
import {
  BookOpen,
  Download,
  Hand,
  Keyboard,
  Layers3,
  Move3d,
  Sparkles,
  Crosshair,
  X,
} from 'lucide-react'
import HelpDemo from './HelpDemo'

const SECTIONS = [
  {
    icon: BookOpen,
    title: '导入数据',
    items: [
      '三种方式：四个目录、四个单文件、直接拖入页面（也可以拖进导入窗口）。',
      '四目录/拖入会按文件名 + 切片坐标（cx / cy）自动配对；找不到配对的文件会出现在左侧“未分组文件”。',
      '包含 he / ihc / he_geo / ihc_geo 子目录的父目录也可以直接选择整个上级目录导入。',
    ],
  },
  {
    icon: Layers3,
    title: '视图布局与图层',
    items: [
      '顶部“视图布局”切换 2 View（左右对照）与叠加（HE/IHC 单画布 + 可独立调透明度）。',
      '2 View 默认双屏联动缩放和平移，可用顶部开关关闭。',
      'HE / IHC / 手动标测均可在视图里单独显示或隐藏。',
    ],
  },
  {
    icon: Move3d,
    title: '微调 IHC 图像 / 标测',
    items: [
      '顶部“微调目标”选择 IHC 图像（整张图平移）或 IHC 标测（仅标注平移），用于手动配准。',
      '方向键每次移动 1 px；独立于 IHC 标测偏移的是 IHC 图像偏移；HE 标测固定不动。',
      '两个偏移独立、按切片组保存；重置按钮可清零当前目标偏移。',
    ],
  },
  {
    icon: Crosshair,
    title: '锚点配准',
    items: [
      '点“锚点”进入配准模式，在任一侧点击一个解剖结构，两侧会出现一对锚点；再拖动另一侧到同一结构。',
      '点“完成”应用偏移，点“取消”或按 Esc 放弃；锚点模式下方向键不可用（避免误动）。',
      '切换切片组、导入数据或退出标注模式会自动退出锚点。',
    ],
  },
  {
    icon: Hand,
    title: '标注（套索 / 画笔 / 橡皮 / 细胞核）',
    items: [
      '标注入口：CaseStrip 右侧“标注”按钮；工具栏里有 5 个工具（浏览 / 套索 / 画笔 / 橡皮 / 细胞核）。',
      '“填充”滑块控制 HE / IHC 标测轮廓内的填充透明度（0–100%），0 表示只保留轮廓。',
      '套索：按住左键沿肿瘤边缘拖动，松开自动闭合；画笔：拖动涂抹大块区域，笔刷大小以图像像素计。',
      'Alt + 画笔 = 临时橡皮；显式橡皮工具只擦除手动画的区域；所有笔触合并成一个区域，撤销/重做覆盖画、擦、分级。',
      '细胞核工具：先选等级（阴性蓝 / 弱阳黄 / 中紫 / 强红），点击或拖过细胞核即可赋级，Alt 点击/拖过清除手动等级；未手动分级的细胞核沿用导入分类：名称含 Positive（如 IHC: Positive / HE: Positive）默认红色（强），其余默认阴性蓝。',
      '“核等级着色”开关控制是否按等级着色；使用细胞核工具期间自动开启；着色只作用于 IHC 视图与叠加视图，HE 保持原标注色。',
      '所有手动标注保存在浏览器 IndexedDB，刷新页面或重新导入后恢复（按数据集 + 切片组保存）。',
      '切片组导入肿瘤 mask 后，套索 / 画笔 / 橡皮改为直接涂改 mask 像素（HE / IHC 两侧均可），进入标注时自动显示 mask；涂改可撤销/重做/清空。',
      '“导出区域”下载手动肿瘤区域 GeoJSON；“导出 GeoJSON”下载配准后的 IHC GeoJSON，并写入分级属性；有 mask 时标注栏还会出现“导出 Mask”，下载灰度二值 PNG。',
    ],
  },
  {
    icon: Keyboard,
    title: '快捷键',
    items: [
      '← ↑ ↓ →  微调 IHC 图像 / IHC 标测（1 px，依当前“微调目标”）',
      'Ctrl / Cmd + Z  撤销（套索、画笔、橡皮、分级各算一步）',
      'Ctrl / Cmd + Shift + Z  重做',
      '1 – 4  细胞核工具：选择 阴性 / 弱阳 / 中 / 强',
      'Esc  取消正在进行的锚点 / 正在画的套索或画笔线',
    ],
  },
  {
    icon: Download,
    title: '导出内容',
    items: [
      '导出 GeoJSON：当前 IHC 标注，带 ihc_grade / ihc_grade_label / ihc_grade_color / ihc_grade_manual / in_tumor_region 属性。',
      '导出区域：当前切片组的手动肿瘤区域（含偏移），是一个 Polygon / MultiPolygon。',
      '导出 Mask：涂改后的肿瘤 mask PNG，灰度二值（肿瘤 255 / 背景 0），与原 mask 同尺寸。',
      '导出的文件都应用了当前 IHC 标测偏移，保证显示和文件一致。',
    ],
  },
]

export default function HelpDialog({ onClose }) {
  const [tab, setTab] = useState('guide')

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center bg-[#101215]/72 p-4 backdrop-blur-[3px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[calc(100vh-32px)] w-full max-w-[680px] flex-col overflow-hidden rounded-xl border border-[#3c4553] bg-[#24262a] shadow-[0_30px_90px_rgba(0,0,0,0.55)]">
        <header className="relative flex shrink-0 items-start justify-between gap-4 border-b border-[#373d46] bg-[linear-gradient(145deg,#2c3036,#25272b)] px-5 py-4">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#5c7db3]/50 to-transparent" />
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#47649b]/60 bg-[#293a58]/70 text-[#96b8f7]">
              <BookOpen className="h-5 w-5" strokeWidth={1.7} />
            </div>
            <div>
              <h2
                id="help-title"
                className="text-[14px] font-medium text-[#e4e9f0]"
              >
                使用教程
              </h2>
              <p className="mt-1 text-[10px] leading-4 text-[#8993a1]">
                所有数据都在浏览器内解析，不上传服务器。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8b949f] transition-colors hover:bg-white/[0.06] hover:text-[#d8e0e9]"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex shrink-0 items-center gap-1 border-b border-[#323842] bg-[#22242a] px-4 py-2">
          <button
            type="button"
            onClick={() => setTab('guide')}
            aria-pressed={tab === 'guide'}
            className={`flex h-7 items-center gap-1.5 rounded px-3 text-[10.5px] transition-colors ${
              tab === 'guide'
                ? 'bg-[#3b4557] text-[#dbe6f5]'
                : 'text-[#8a919c] hover:text-[#c2ccda]'
            }`}
          >
            图文说明
          </button>
          <button
            type="button"
            onClick={() => setTab('demo')}
            aria-pressed={tab === 'demo'}
            className={`flex h-7 items-center gap-1.5 rounded px-3 text-[10.5px] transition-colors ${
              tab === 'demo'
                ? 'bg-[#3b4557] text-[#dbe6f5]'
                : 'text-[#8a919c] hover:text-[#c2ccda]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.8} />
            上手演示
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === 'demo' ? (
            <HelpDemo />
          ) : (
          <div className="overflow-hidden rounded-lg border border-[#323842]">
            {SECTIONS.map((section, index) => {
              const Icon = section.icon
              const isLast = index === SECTIONS.length - 1
              return (
                <section
                  key={section.title}
                  className={`flex gap-3 px-4 py-3 ${
                    isLast ? '' : 'border-b border-[#2f353f]'
                  } ${index % 2 === 0 ? 'bg-[#262a30]' : 'bg-[#24272c]'}`}
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#3f4754] bg-[#2d3138] text-[#8fb0de]">
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[11.5px] font-medium text-[#cdd5de]">
                      {section.title}
                    </h3>
                    <ul className="mt-1 space-y-1 text-[9.5px] leading-[1.45] text-[#8a94a1]">
                      {section.items.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <span className="mt-[3px] h-1 w-1 shrink-0 rounded-full bg-[#4e5a6e]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )
            })}
          </div>
          )}

          <p className="mt-3 text-center font-mono text-[9px] uppercase tracking-[0.18em] text-[#5c6672]">
            PathoAlign · LOCAL-FIRST
          </p>
        </div>
      </div>
    </div>
  )
}
