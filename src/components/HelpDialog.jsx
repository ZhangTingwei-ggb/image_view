import { useEffect, useState } from 'react'
import {
  BookOpen,
  Download,
  Hand,
  Keyboard,
  Layers3,
  Move3d,
  Paintbrush,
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
      '切割流程输出的整个 out/ 根目录可直接导入；viewer_geo/ 优先于 he_geo / ihc_geo，raw_geojson/ 备份自动跳过。',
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
    title: '标注（浏览 / 细胞核 / DAB）',
    items: [
      '标注入口：CaseStrip 右侧“标注”按钮；工具栏里有浏览 / 细胞核两个工具，以及 DAB 阈值、填充、手动等级、撤销/重做/清空分级。',
      '“填充”滑块控制 HE / IHC 标测轮廓内的填充透明度（0–100%），0 表示只保留轮廓。',
      'DAB 阈值：0–0.1、步长 0.001，默认 0.02；细胞 DAB 光密度 ≥ 阈值判为强阳性（红），否则阴性（蓝）。',
      'HE 侧按匹配到的 IHC 细胞同步变色：阳性红、阴性绿、未匹配亮黄。',
      '手动等级：四个等级按钮始终显示（阴性蓝 / 弱阳黄 / 中紫 / 强红）；点任一等级会自动切到细胞核工具，点击或拖过细胞核即可赋级，Alt 点击/拖过清除手动等级；手动分级优先于 DAB 自动结果。',
      '核等级着色默认开启，无需单独切换，退出标注后也保持。',
      '所有手动分级保存在浏览器 IndexedDB，刷新页面或重新导入后恢复（按数据集 + 切片组保存）。',
      '“清空分级”只清除手动细胞核等级，可撤销；Mask 涂改请使用“Mask”面板。',
      '“导出 GeoJSON”下载配准后的 IHC GeoJSON，写入当前 DAB 阈值和每个细胞核的分级属性。',
    ],
  },
  {
    icon: Paintbrush,
    title: 'Mask（显示 / 编辑）',
    items: [
      'CaseStrip 右侧“Mask”按钮打开统一面板，与“标注”互斥；切片组必须包含 Mask 图片。',
      'Mask 默认关闭：进入标注或配准不会自动叠加，只有点“Mask”打开面板时才显示，之后由面板开关控制。',
      '面板里可切换 Mask 显示 / 隐藏、调整叠加透明度，并用套索 / 画笔 / 橡皮直接涂改。',
      '套索：按住左键沿肿瘤边缘拖动，松开自动闭合；画笔：按“笔刷”半径涂抹，Alt 临时擦除；橡皮：擦除回背景。',
      '工具默认停在“浏览”，用它拖动平移画面；套索 / 画笔 / 橡皮只负责编辑，橡皮只擦除已有肿瘤像素。',
      '“配准 / 标注 / Mask”三个开关固定在 CaseStrip 左侧且互斥，点开一个会自动收起另一个；细分工具在最右侧 Mask 按钮右边展开。',
      'HE 与 IHC 两侧画布都可以涂改；从叠加视图进入会自动切回 2 View。',
      '涂改可撤销/重做/清空，按切片组保存在 IndexedDB；不会生成或导出手动肿瘤区域 GeoJSON。',
      '“导出 Mask”下载灰度二值 PNG（肿瘤 255 / 背景 0），包含全部涂改。',
    ],
  },
  {
    icon: Keyboard,
    title: '快捷键',
    items: [
      '← ↑ ↓ →  仅在“配准”面板展开时微调 IHC 图像 / IHC 标测（1 px，依当前“微调目标”）',
      '标注模式下 ← / →  调整 DAB 阈值（0.001/次，Shift 0.01）',
      'Ctrl / Cmd + Z  撤销（分级或 Mask 涂改各算一步）',
      'Ctrl / Cmd + Shift + Z  重做',
      '1 – 4  标注模式：选择 阴性 / 弱阳 / 中 / 强',
      'L / B / E  Mask 面板：套索 / 画笔 / 橡皮',
      'Esc  取消正在进行的锚点、正在画的套索或画笔线，或退出 Mask 面板',
    ],
  },
  {
    icon: Download,
    title: '导出内容',
    items: [
      '导出 GeoJSON：当前 IHC 标注，带 ihc_grade / ihc_grade_label / ihc_grade_color / ihc_grade_manual / ihc_grade_auto / ihc_dab_threshold 属性。',
      '导出 Mask：涂改后的 Mask PNG，灰度二值（肿瘤 255 / 背景 0），与原 Mask 同尺寸。',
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
