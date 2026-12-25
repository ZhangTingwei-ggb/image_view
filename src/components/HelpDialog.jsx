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
      '导入含 image_view_wsi.json 的 IHC_YOLO 推理目录可浏览全片。低倍看切片原图，放大后可开关核轮廓。需要手动分级时请导入对应的切片组。',
      'WSI 右侧“细胞统计”可切换“全片”和“当前视野”。核坐标加载后，平移或缩放停止时按视野内的核中心计数。窄屏点切片标题栏的图表按钮查看。',
      'WSI 轮廓和统计沿用标注分级配色：阴性蓝、弱阳紫、中阳橙、强阳红。隐藏核轮廓不影响统计。',
      'WSI 标题下可调 DAB 的 1+、2+、3+ 下限，达到下限即进入该级。拖动时轮廓、四级计数和阳性率随之更新。“恢复原值”回到原始推理分级，文件保持不变。',
      'WSI 请保留 dab.bin，带逐核 DAB 的旧版 points.geojson 也能用。精简版缺少测量值时可用 IHC_YOLO 的 backfill_dab 补充；只有分级时沿用原色。',
    ],
  },
  {
    icon: Layers3,
    title: '视图布局与图层',
    items: [
      '顶栏可切换 2 View（左右对照）、叠加、HE 专注、IHC 专注。小屏幕可从下拉列表选择视图。',
      '点“配准 / 标注 / Mask”展开对应工具栏，再点一次或点右端 × 收起。工具较多时可横滑、滚动鼠标滚轮或点两端箭头。',
      '2 View 默认双屏联动缩放和平移，可用顶部开关关闭。',
      '每个视图左下角的图层按钮可分别显示或隐藏 HE、IHC 标测。',
    ],
  },
  {
    icon: Move3d,
    title: '微调 IHC 图像 / 标测',
    items: [
      '打开顶栏“配准”，选择 IHC 图像（整张图平移）或 IHC 标测（仅标注平移）。',
      '方向键每次移动 1 px，HE 标测固定不动。配准时显示当前目标的偏移坐标。',
      '图像和标测的偏移相互独立。切换切片组会保留各组偏移；点“重置”可将当前目标归零。',
    ],
  },
  {
    icon: Crosshair,
    title: '锚点配准',
    items: [
      '点“锚点”进入配准模式，在任一侧点击一个解剖结构，两侧会出现一对锚点；再拖动另一侧到同一结构。',
      '点“完成”应用偏移，点“取消”或按 Esc 放弃；锚点模式下方向键不可用（避免误动）。',
      '切换视图、切换切片组、导入数据或收起配准工具栏会自动退出锚点。',
    ],
  },
  {
    icon: Hand,
    title: '标注（浏览 / 细胞核 / DAB）',
    items: [
      '点顶栏“标注”后，可选择浏览或细胞核工具、手动分级、调整填充和 DAB 阈值，以及撤销、重做和清空分级。',
      '“填充”滑块控制 HE / IHC 标测轮廓内的填充透明度（0–100%），0 表示只保留轮廓。',
      'PATCH 的 DAB 阈值：0–0.1、步长 0.001，默认 0.02；细胞 DAB 光密度 ≥ 阈值判为强阳性（红），否则阴性（蓝）。',
      'HE 侧按匹配到的 IHC 细胞同步变色：阳性红、阴性绿、未匹配亮黄。',
      '手动等级：阴性蓝 / 弱阳紫 / 中阳橙 / 强阳红。点任一等级会自动切到细胞核工具，点击或拖过细胞核即可赋级，Alt 点击/拖过清除手动等级；手动分级优先于 DAB 自动结果。',
      '核等级着色默认开启，无需单独切换，退出标注后也保持。',
      '所有手动分级保存在浏览器 IndexedDB，刷新页面或重新导入后恢复（按数据集 + 切片组保存）。',
      '“清空分级”只清除手动细胞核等级，可撤销；Mask 涂改请使用“Mask”面板。',
      '点手动等级旁的“导出 GeoJSON”，下载配准后的 IHC GeoJSON，其中包含当前 DAB 阈值和每个细胞核的分级属性。',
    ],
  },
  {
    icon: Paintbrush,
    title: 'Mask（显示 / 编辑）',
    items: [
      '有 Mask 图片的切片组可点顶栏“Mask”打开工具栏。',
      'Mask 默认关闭：进入标注或配准不会自动叠加，只有点“Mask”打开面板时才显示，之后由面板开关控制。',
      '面板里可切换 Mask 显示 / 隐藏、调整叠加透明度，并用套索 / 画笔 / 橡皮直接涂改。',
      '套索：按住左键沿肿瘤边缘拖动，松开自动闭合；画笔：按“笔刷”半径涂抹，Alt 临时擦除；橡皮：擦除回背景。',
      '工具默认停在“浏览”，用它拖动平移画面；套索 / 画笔 / 橡皮只负责编辑，橡皮只擦除已有肿瘤像素。',
      '每张 Mask 选一个类别，只对 Mask 前景赋型，背景保持 0。按 1、2、3 分别选择导管原位癌、浸润性癌、其他（不确定或混合类型）；颜色随类别变化。',
      'HE 与 IHC 两侧画布都可以涂改。叠加视图中打开 Mask 或选择绘制工具会自动切回 2 View。',
      '涂改可撤销/重做/清空，按切片组保存在 IndexedDB；不会生成或导出手动肿瘤区域 GeoJSON。',
      '“导出类别”下载单通道 8 位灰度 PNG（背景 0 / 原位癌前景 1 / 浸润癌前景 2），包含全部涂改；数值 1、2 在普通看图软件中接近黑色，不代表没有前景。',
    ],
  },
  {
    icon: Keyboard,
    title: '快捷键',
    items: [
      '配准模式下 ← ↑ ↓ →  微调 IHC 图像 / IHC 标测（每次 1 px）',
      'Mask 模式下 ↑ / ↓ 切换上一组 / 下一组，左侧目录自动滚动到当前组',
      '标注模式下 ← / →  调整 DAB 阈值（0.001/次，Shift 0.01）',
      'WSI 中选中任一 DAB 滑块后，方向键微调，按住 Shift 加速。',
      'Ctrl / Cmd + Z  撤销（分级或 Mask 涂改各算一步）',
      'Ctrl / Cmd + Shift + Z  重做',
      '1 – 4  标注模式：选择 阴性 / 弱阳 / 中 / 强',
      '1 / 2 / 3  Mask 模式：导管原位癌 / 浸润性癌 / 其他',
      'L / B / E  Mask 面板：套索 / 画笔 / 橡皮',
      'Esc  取消正在进行的锚点、正在画的套索或画笔线，或退出 Mask 面板',
    ],
  },
  {
    icon: Download,
    title: '导出内容',
    items: [
      '标注 → 导出 GeoJSON：应用当前 IHC 标测偏移，保留细胞核分级和 DAB 阈值。',
      '导出类别：与原 Mask 同尺寸的单通道 PNG，只把涂改后前景设为 1（原位癌）或 2（浸润癌），背景保持 0。',
      '天津任务：一次标完后确认已标 1500、未标 0，点击“批量导出回传 ZIP”即可一次下载，无需另存进度。中途可用“保存进度 JSON”单独备份。回传 ZIP 只含 labels.json 和已选癌类的 Mask，其他与未标不生成图片。跳到下一张未标会定位尚未选类别的图片。',
      '普通目录批量导出：ZIP 内含 mask 文件夹与 labels.json、labels.csv，默认不附原图，记录每张的前景/背景像素数、像素值计数及 training_eligible（是否可用于分型训练）。',
      '普通目录中“其他”或未分型的 PNG 全为 0，training_eligible 为 false；不要当阴性训练样本。已选癌类型但前景为空的 Mask 不导出，批量时记录在 skipped。全前景 Mask 保持原状并记录警告。',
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
