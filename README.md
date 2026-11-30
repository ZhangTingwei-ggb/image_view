# PathoAlign

链接:https://zhangtingwei-ggb.github.io/image_view/

一个本地优先的 HE / IHC 病理切片双屏对比与像素级配准工作台。使用 React（Vite）+ Tailwind CSS + Leaflet 构建，支持普通 TIFF / BigTIFF、HE / IHC 双侧 GeoJSON、分角色目录导入，以及图像 / 标注的独立像素级微调。所有数据均在浏览器内解析，不上传服务器。

[![Live Demo](https://img.shields.io/badge/demo-live-brightgreen)](https://ZhangTingwei-ggb.github.io/image_view/)

## 快速开始

```bash
npm install
npm run dev
# http://localhost:5173
```

生产构建：

```bash
npm run build
npm run preview
```

首次打开会加载 3 个内置演示病例。

## 导入数据

点击顶部 **导入数据** 打开导入窗口，支持三种方式：

1. **四个目录**：分别选择 HE 图像、HE GeoJSON、IHC 图像、IHC GeoJSON 目录。
2. **四个单文件**：每个角色点“单文件”，选择一张 TIFF 或一份 GeoJSON；系统将它们作为一组手动配对导入，不要求文件名相同。
3. **拖放**：
   - 把文件/文件夹拖到导入窗口顶部的虚线区域，自动识别并分配角色。
   - 也可以直接拖到对应的四张卡片上，手动指定角色。
   - 关闭导入窗口后，直接把文件或文件夹拖到整个应用窗口，也会识别并自动导入。

封闭式目录导入会先按 **病例根名 + `cx / cy` 切片坐标** 的切片身份精确配对，再回退到文件名、数字编号和最长公共前缀。同时支持 `he_all / ihc_all / he_geo_all / ihc_geo_all` 这类扁平目录，以及 `he/<case>/`、`he_geo/<case>/` 这类按病例分层的目录。单文件模式下四份文件组成一组“手动配对”切片。

也可以点击导入窗口底部的 **快速选择单个上级目录自动识别**，选择包含 `he / ihc / he_geo / ihc_geo` 子目录的父目录：

```text
.../20260924_gd_he_ihc/test/image
.../20260924_gd_he_ihc/test/image_all
```

## 功能一览

- 浏览器内解码普通 TIFF 与 **BigTIFF**（`geotiff`，失败回退 `utif`）
- 导入阶段只扫描元数据，图像与 GeoJSON 在选中切片时按需加载
- HE / IHC 图像自动配对，支持两个 GeoJSON 同时归档到同一切片组
- HE 标测统一按亮黄 `#ffea00` 显示（旧 GeoJSON 里的 QuPath 红 `[255,0,0]` 会自动映射为亮黄）；HE/IHC 阳性细胞统一按红色 `#ef4444` 显示
- **肿瘤组织 mask 叠加与涂改**：`batch_cut_he_ihc.py` / `cut_patches.py` 切 patch 时会一并输出 `<stem>_mask.png`（二值 0/255，肿瘤 class 1）。把 `mask/` 目录一起导入（导入窗口有独立的“肿瘤 mask”槽，按 `cx/cy` 自动与 HE/IHC 配对）后，顶栏下方的 **肿瘤 mask** 开关可在 HE / IHC / 叠加三种视图中显示半透明红色肿瘤区域，旁边的滑块调整透明度。mask 黑色背景在浏览器内转为全透明，不会遮挡切片。有 mask 的切片组进入标注模式后，套索 / 画笔 / 橡皮直接涂改 mask 像素（HE 与 IHC 两侧均可），标注栏“导出 Mask”下载灰度二值 PNG（肿瘤 255 / 背景 0）；涂改可撤销/重做/清空，并按切片组保存在浏览器 IndexedDB。
- 双屏独立图层
  - HE 视图默认只显示 HE 标测（亮黄 #ffea00），可通过图层面板开启 IHC 标测（绿）
  - IHC 视图默认只显示 IHC 标测，可通过图层面板开启 HE 标测；两个图层均不再填充，只保留轮廓
  - 两侧视图的每个图层都可以单独显示/隐藏
- 视图布局切换：`2 View` 并排 / `叠加` 单画布
  - 叠加视图把 HE 与 IHC 图像绘制在同一张画布上，HE 在下、IHC 在上
  - `IHC 专注` / `HE 专注`：整个页面只保留对应的一张图，便于标注（标注模式只作用在 IHC 视图，所以在 HE 专注下标注栏会隐藏）
  - HE / IHC 各有独立的 0–100% 不透明度滑块，默认 HE 100%、IHC 50%
  - 白色灯箱底衬，半透明叠加时不会因深色背景变暗
  - 两套标测共用 HE 视图的显示开关，切换视图时状态一致
  - 叠加视图沿用 `IHC 图像` / `IHC 标测` 两套偏移，切换回 2 View 时偏移完全保留
  - 缩放、平移、适配视图、坐标读数与 2 View 一致
- 图像级配准
  - 微调目标切换：`IHC 图像` / `IHC 标测`
  - 移动 IHC 图像时，HE 图像与所有 GeoJSON 保持不动，便于利用标测参考手动配准
  - 移动 IHC 标测时，该标测在两侧视图同步移动；HE 标测保持不动
- 两点锚点配准：在任一侧点击放置基准锚点，拖动另一侧锚点对齐后一键应用偏移
- 手动标注：自由套索 / 画笔 / Alt 橡皮擦 / 细胞核 IHC 分级（阴性 / 弱 / 中 / 强）
- 右侧细胞统计：总细胞数、各等级数量与百分比、阳性率（≥1+），手动分级实时生效；默认收起，点 **标注** 才展开，退出标注自动收起
- 配准入口与 **标注** 同处 CaseStrip 右侧（位于标注左边），默认收起，点击 **配准** 才展开微调目标 / 锚点 / 偏移
- 手动标注自动保存在浏览器，刷新后可恢复；肿瘤区域与细胞核等级分别导出
- 1 px 键盘微调
- 统一 Y↓ 图像坐标，无需手动切换 Y 轴
- 双屏同步缩放与平移；缩放使用双图同步动画
- 导出应用了当前标测偏移的 `原名_registered.geojson`
- 深色三栏界面（左侧数据目录默认紧凑 160px 常驻）、切片树、搜索、未分组文件提示

## 文件结构

```text
.
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── vite.config.js
├── README.md
├── scripts/
│   └── generate-demo.mjs
├── public/
│   ├── favicon.svg
│   └── demo/
│       ├── HE_patient01.svg
│       ├── IHC_patient01.svg
│       ├── pat01.geojson
│       └── ...
└── src/
    ├── main.jsx
    ├── App.jsx                     # 导入、懒加载、同步、标测/图像偏移、键盘、导出
    ├── index.css
    ├── components/
    │   ├── TopBar.jsx
    │   ├── Sidebar.jsx
    │   ├── CaseStrip.jsx           # 配准开关（微调目标、偏移、锚点）、标注入口
    │   ├── StatsPanel.jsx          # 右侧 IHC 细胞统计（总数/分级/阳性率）
    │   ├── AnnotationBar.jsx       # 套索 / 画笔 / 橡皮 / 细胞核分级工具栏
    │   ├── SliceViewer.jsx         # Leaflet 双图、双标测图层、图像偏移
    │   ├── OverlayViewer.jsx       # HE / IHC 单画布叠加、透明度、双标测
    │   ├── annotationTheme.js      # 标测配色与 pane 名称
    │   ├── ImportSourcesDialog.jsx # 四目录/四单文件/拖放导入
    │   ├── WorkspaceEmpty.jsx
    │   ├── ImportOverlay.jsx
    │   └── ToastViewport.jsx
    ├── data/
    │   ├── demo.js
    │   └── demoGeoJSON.js
    └── utils/
        ├── grouping.js             # LCP、数字/切片坐标匹配、手动配对
        ├── files.js                # 目录扫描、角色识别、TIFF/GeoJSON 解析
        ├── importSources.js        # 拖放目录遍历与角色推断
        ├── annotations.js          # 套索/画笔几何、等级颜色、导出属性
        ├── annotationTools.js      # Leaflet 套索 / 画笔 / 橡皮交互
        ├── annotationStore.js      # IndexedDB 标注持久化
        ├── manualAnnotations.js    # 标注/分级 reducer 与撤销栈
        └── geojson.js              # 规范化、坐标平移/翻转、导出
```

## 自动匹配算法

实现位于 [`src/utils/grouping.js`](src/utils/grouping.js)。

### 文件名规范化

```text
HE_patient01.tif  -> patient01
IHC_patient01.tif -> patient01
pat01.geojson     -> pat01
```

真实切片示例：

```text
2615446-1_he_tile_cx49117_cy66250_1000_m50_mpp0.5.tif
2615446-1_he_tile_cx49117_cy66250_1000_m50_mpp0.5_IHC_tile_HER2.tif
2615446-1_he_tile_cx49117_cy66250_1000_m50_mpp0.5_HE.geojson
2615446-1_he_tile_cx49117_cy66250_1000_m50_mpp0.5_IHC_HER2.geojson
```

规范化步骤：

1. 移除 `he_tile` / `IHC_tile` 等模态与 tile 标记。
2. 移除 `HER2`、`KI67`、`ER`、`PR` 等检测指标后缀，避免指标里的数字（如 `HER2` 的 `2`、`KI67` 的 `67`）干扰病例编号比较。
3. 截断到 `tile_cx…_cy…` 之前，得到病例根名，例如 `2615446-1`。
4. 用 `病例根名|cx|cy` 组成切片身份，先做精确配对。

因此上面四个文件会归入同一个切片组，并分别显示 HE 与 IHC 两份标测。若同一病例下 HE / IHC 的切片坐标集合不完全一致，多出来的切片会各自保留为单图组，而不是错配到相邻切片。

### 最长公共前缀

```js
export function longestCommonPrefix(strings = []) {
  if (!strings.length) return ''
  let prefix = strings[0]

  for (let i = 1; i < strings.length; i += 1) {
    let cursor = 0
    while (
      cursor < prefix.length &&
      cursor < strings[i].length &&
      prefix[cursor] === strings[i][cursor]
    ) cursor += 1
    prefix = prefix.slice(0, cursor)
    if (!prefix) break
  }
  return prefix
}
```

原始示例三个文件名的整体 LCP 为空，因此程序会先移除 HE / IHC 模态词，配对图像，再用 LCP、数字签名、`cx/cy` 坐标与标注侧别将 GeoJSON 归属到正确的切片组。

### 手动四文件配对

如果导入窗口中的每个角色只有一个文件（或标注目录留空），系统使用 `forceSingleGroup` 模式：

- HE 图像与 IHC 图像直接组成一个组，不要求文件名相同
- HE / IHC GeoJSON 按角色分别关联
- 组上会显示“手动配对”
- 适合文件名没有共同前缀、但用户明确知道四个文件属于同一区域的情况

## 双标测与图像配准

### 图层

每个切片的两个 GeoJSON 会分别加载：

- HE 标测：红色半透明
- IHC 标测：绿色半透明

下方图层面板按视图独立控制显示：

- HE 图像视图默认：HE 标测
- IHC 图像视图默认：IHC 标测
- 点击图层标签可以显示/隐藏对应图层

### 微调目标

CaseStrip 右侧提供：

- **图像**：方向键移动 IHC 图像
- **标测**：方向键移动 IHC GeoJSON

两种偏移完全独立，每个切片组分别保存。HE 标测固定不动，用作配准参照。

### 叠加视图

顶部 **视图布局** 切换到 **叠加** 后，HE 与 IHC 图像会绘制在同一张画布上，用于观察配准误差与形态差异：

1. HE 图像作为底层，IHC 图像叠加在上层，共享同一套图像 / 标测坐标。
2. 左上角 **叠加强度** 提供两个独立滑块：`HE 图像`、`IHC 图像`，各 0–100%。默认 HE 100% / IHC 50%，先看清 HE 形态，再用 IHC 半透明叠加。
3. 标注沿用 HE 视图的开关：左下角图层面板可分别显示/隐藏 HE 标测（亮黄）与 IHC 标测（绿），切换回 2 View 时状态保持一致。
4. 位置调整沿用 `IHC 图像` / `IHC 标测` 两套偏移与方向键；偏移保存在切片组上，切到 2 View 或其它切片再回来都不会丢失。
5. 锚点配准需要两张独立画布，因此叠加视图下 **锚点** 按钮会禁用；切到 2 View 即可使用。

### 配准开关与细胞统计

CaseStrip 右侧提供 **配准** 开关（默认关闭，位于 **标注** 左边，和 **标注** 一样的交互）：

1. 默认只显示 **配准** 与 **标注** 两个按钮，二者相邻，不占用观察界面。
2. 点击 **配准** 后，展开微调目标（**图像** / **标测**）、**锚点** 按钮、offset 数字与重置按钮；再次点击收起。收起时如果正在锚点配准会自动取消。
3. 标注相关的手动修改（套索 / 画笔 / 分级）不受此开关影响。

右侧 **细胞统计** 面板默认收起；进入 **标注** 模式后自动展开，退出标注自动收起（也可手动展开 / 收起）。面板按当前切片组的 IHC 细胞核实时统计：

- 顶部为 **总细胞数**；每个等级一行：色点、数量、占总数百分比与进度条。
- 底部为 **阳性率（≥1+）**，即 弱 + 中 + 强 三种阳性细胞占全部细胞的比例。
- 统计结果 = 手动分级优先（已手动分级的核显示在“手动分级 N”中）> 导入分类（`*: Positive` 记为强阳性）> 其余为阴性；切换切片组或重新分级时自动刷新。
- 面板可收起（右上角箭头），收起后为一条窄图标栏。

### 涂改并导出肿瘤 mask

切片组导入肿瘤 mask 后，标注模式下的套索 / 画笔 / 橡皮会**直接涂改 mask 像素**（不再生成矢量肿瘤区域），HE 与 IHC 两侧画布都可以画；进入标注时 mask 会自动显示。

- 套索：松开后填充为肿瘤；画笔：按“笔刷”半径（图像像素）涂抹肿瘤，按住 Alt 临时擦除；橡皮：擦除回背景。
- 每次涂改与撤销 / 重做 / 清空共用标注栏的历史；清空会把 mask 恢复为导入时的样子。
- 标注栏 **导出 Mask** 按钮下载 `<原名>_edited.png`：与原 mask 同尺寸的灰度二值图，肿瘤 = 255、背景 = 0，包含全部涂改；不受叠加显示透明度影响。
- 涂改按数据集 + 切片组保存在 IndexedDB，重新导入同一数据集后可继续编辑。
- 有 mask 的切片组不再通过这三个工具生成 / 更新矢量肿瘤区域，区域 GeoJSON 导出按钮会隐藏；叠加视图只显示 mask，涂改请切到 2 View 或专注视图。

### 手动标注

CaseStrip 的 **标注** 按钮打开标注工具栏，同时立即按等级给 IHC 细胞核着色（阴性为蓝色），工具仍默认停留在 **浏览**。所有手动标注都按切片组保存，只作用于 IHC 图像 / IHC GeoJSON：

- **浏览**：回到平移 / 缩放，不编辑。
- **套索**：按住左键沿肿瘤边缘拖动，松开自动闭合成多边形，并按约 1–2 屏幕像素的容差简化顶点。拖动过程中显示虚线预览，Esc 取消。
- **画笔**：拖动涂抹大面积区域，笔刷半径以图像像素为单位，屏幕上的圆形光标随缩放变化；按住 `Alt` 再拖动即临时切换为橡皮擦。
- **橡皮**：显式橡皮擦工具，只擦除手动画出的区域，不改动导入的 HE / IHC 标测。
- **细胞核**：在 IHC GeoJSON 的细胞核多边形上标注 IHC 阳性等级。选择等级后点击或拖过细胞核即可赋级，`1`–`4` 切换等级，`Alt` 点击/拖过清除手动等级。
- 撤销 / 重做：`Ctrl+Z` / `Ctrl+Shift+Z`，一次套索、一次画笔或一次分级拖动记为一步。
- **核等级着色**：独立开关。关闭时保持原始绿色标测；开启时按等级着色。使用细胞核工具期间会自动开启，保证分级有可见反馈。着色只在 IHC 视图和叠加视图生效，HE 视图保持原绿色标测，便于同时观察形态。

等级颜色与导出属性：

| 等级 | 颜色 | `ihc_grade` |
| --- | --- | --- |
| 阴性 | 蓝 `#3b82f6` | `negative` |
| 弱阳性 | 黄 `#facc15` | `weak` |
| 中等阳性 | 紫 `#a78bfa` | `moderate` |
| 强阳性 | 红 `#ef4444` | `strong` |

- 导出主 GeoJSON 时会把 `ihc_grade`、`ihc_grade_label`、`ihc_grade_color`、`ihc_grade_manual`、`ihc_grade_auto`（沿用导入的阳性分类）、`in_tumor_region` 写入每个细胞核的 `properties`。导入的 `*: Positive` 细胞在分级视图中默认显示为强阳性红色。
- 未手动分级的细胞核沿用导入分类：`*: Positive` 细胞默认显示为强阳性红色，其余为阴性蓝色。- **导出区域** 单独下载 `原名_annotations.geojson`，包含所有手动肿瘤区域，并应用当前 IHC 标测偏移。
- 手动区域存放在 IHC 标测坐标系中，因此调整 IHC 标测偏移时，区域会和细胞核一起移动，保持配准关系。
- 标注和细胞核等级保存在浏览器 IndexedDB（按数据集 + 切片组），刷新页面或重新导入同一数据集后可恢复。
- 标注模式下锚点配准会禁用；叠加视图同样支持套索、画笔、橡皮和细胞核分级。

### 锚点配准

CaseStrip 的 **锚点** 按钮提供两点配准流程：

1. 点击 **锚点** 进入配准模式。
2. 在 HE 或 IHC 任一侧点击一个解剖结构，两侧同一图像坐标会出现一对锚点；被点击的一侧是固定基准。
3. 拖动另一侧的橙色锚点，把它对齐到同一个解剖结构；固定锚点不会移动。顶部会实时显示将应用的 `ΔX / ΔY`。
4. 点击 **完成**，系统计算 `HE 锚点 − IHC 锚点` 的像素偏移，并把该偏移作为 IHC 标测的绝对偏移应用。标测会移动到 HE 基准锚点所在的结构上。
5. 点击 **取消** 或按 `Esc` 放弃，不修改现有偏移。

配准过程中方向键微调会暂停，避免误移动。切换切片组或重新导入都会自动退出锚点模式并清除临时锚点。

### 坐标系

所有图像与标测统一使用 **Y↓ 图像坐标**（左上角原点，y 向下增大），与 QuPath / OpenSlide 导出的坐标一致。显示到 Leaflet 时统一做一次翻转：

```text
leafletLat = imageHeight - y
```

因此方向键、锚点、偏移量与导出的 GeoJSON 都在同一套坐标中计算：

- `ArrowUp` 让 y 减 1，`ArrowDown` 让 y 加 1
- 不需要再手动切换 Y 轴方向

### 性能与偏移

- 每个标测层使用独立 Leaflet pane 与独立 SVG renderer
- 方向键只修改 pane 的 CSS `translate3d`，不重新创建/重绘整套 GeoJSON 多边形
- 标测 renderer 使用 `padding: 1.2`：默认 `0.1` 的裁剪范围在放大后不足以覆盖平移后的内容，会表现为一侧空白
- 一个视口以上的额外 padding 可以保证只要平移后的标测仍在屏幕内，SVG 裁剪范围就覆盖整个视口
- 图像偏移使用另一个独立 pane 的 CSS 位移，只移动 IHC 图像
- 偏移按当前缩放级别换算屏幕像素
- 导出时直接复用同一套数据坐标偏移，显示与导出结果一致

## 双屏同步与缩放

### 平移

`move` 事件中同步调用另一张地图：

```js
target.setView(center, zoom, { animate: false })
```

两张地图在同一事件循环内更新，无额外帧等待。

### 缩放

开启 Leaflet zoom animation，并监听源地图的 `zoomanim`：

- 源地图开始缩放动画后，目标地图以相同 target center / zoom 开始动画
- 动画期间暂停普通 move 同步，避免中断动画
- 动画结束后再进行最终视图校正
- 保留同步 flag，防止 target 的 `zoomanim` 回声造成来回触发

这使得两侧缩放同时进行，而不是一侧瞬间跳到目标倍率。

## 导出

- 当前工具栏导出 **IHC 标测**
- 应用 IHC 标测的偏移，而不是图像配准偏移
- 下载文件名：`原名_registered.geojson`
- 深拷贝 FeatureCollection，递归平移所有坐标
- 保留 properties、z 值与 foreign members

## 已验证

- 普通 TIFF 与实际数据中的 **BigTIFF** 解码
- 四目录导入、四单文件手动配对、拖入导入
- 两个 GeoJSON 同时显示在一张 HE 图像上
- 每个视图独立切换 HE / IHC 标测图层
- IHC 图像独立偏移与 IHC 标测独立偏移
- 两点锚点配准与偏移应用
- 叠加视图双图合成、HE / IHC 独立透明度、标测开关与 2 View 共享
- 叠加视图与 2 View 之间的图像 / 标测偏移保持一致
- 套索自动闭合 + 顶点简化、画笔涂抹、Alt 橡皮擦与显式橡皮
- 细胞核分级着色、Alt 清除、1–4 快捷键、整次拖动一步撤销
- 标注与等级写入 IndexedDB，刷新 / 重新导入同一数据集后恢复
- 导出 `_annotations.geojson` 与带 `ihc_grade` 属性的 `_registered.geojson`
- 高倍率下移动标测不再出现边缘空白
- 切片切换、偏移按切片独立保存与恢复
- 真实数据 1100 × 1100 TIFF、698 / 1394 个标注多边形
- `image_all` 664 个文件：166 对 HE/IHC，332/332 GeoJSON 全部关联，0 个未分组
- `npm run build` 通过

## TIFF 说明

- 使用 `geotiff` 读取 BigTIFF，失败时回退 `utif`
- 支持常见 JPEG / LZW / Deflate / 部分 tile 压缩
- 仅当前切片解码，不会在导入时加载全部 TIFF
- 超大千兆像素 WSI 金字塔仍建议使用专用瓦片服务
- 所有数据保存在浏览器内存中，刷新即释放
