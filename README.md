# LeafByte Web — 虫食叶面积复核工具

把 [LeafByte](https://github.com/TheBeruriahIncident/leafbyte)（iOS 端测量叶片虫食/取食面积的开源 App）的核心算法移植到网页端。用于批量导入扫描得到的叶片图像、重新测量取食面积、核对 iPad 上的数据。

- **纯本地运行**：双击 `index.html` 即可，无需联网、无需安装、图像不会上传到任何服务器。
- **算法口径与 LeafByte 一致**：阈值分割、连通域、叶片/取食孔识别、面积换算均逐项对照源码移植，取食百分比可直接与 iPad 结果对比。
- **批量处理 + 手动核对 + CSV 导出**：CSV 列名与 LeafByte 一致，方便和 iPad 导出表对齐。

> 在线体验（GitHub Pages）：https://salty334.github.io/leafbyte-web/

## 快速开始

1. 用浏览器打开 `index.html`（或访问上面的 Pages 链接）。
2. 顶部选择**校准方式**：
   - **比例尺(4点)**：同 LeafByte，图中有 4 个黑点构成的正方形，填「边长」（默认 10 cm）。
   - **扫描DPI**：平板扫描件直接填扫描分辨率（300/600），由 DPI 换算物理面积，无需比例尺点。
3. 点「导入图像」或把文件拖进窗口（可多张）。
4. 左侧列表逐张核对：阈值滑块、`自动(Otsu)`、比例尺 `自动识别/手动点选`；手动修正有 **`涂抹取食`**（直接涂满漏检区域）、**`边缘线补齐`**（沿缺刻外缘画一条线，松手后缺口自动填充为取食面积，同 LeafByte 的 Draw leaf edges）、**`擦除`**（去误判孔）、`撤销`。
5. 点「导出 CSV」得到与 LeafByte 同格式的结果表。

## 算法与 LeafByte 的对应

移植自 LeafByte 源码（`ImageProcessing.swift`、`ThresholdingFilter.coreimage.metal`、`ResultsViewController.swift` 等）：

| 步骤 | LeafByte | 本工具 |
|---|---|---|
| 灰度 | luma = 0.299R + 0.587G + 0.114B | 相同 |
| 阈值 | Otsu（256 桶） | 相同 |
| 前景判定 | 白底 `luma < 阈值`；黑底 `luma > 阈值` | 相同 |
| 连通域 | 4 连通；最大前景 = 叶片；次大 4 个 = 比例尺点 | 相同 |
| 取食孔 | 被叶片包围且与叶片相邻的背景连通域 | 相同 |
| 手动补画 | 用户绘制的边缘并入叶片(第二层)，重新连通域后封闭缺口自动成为孔 | 相同(涂抹/边缘线补齐) |
| 面积 | 总叶面积 = 叶片像素；取食 = 孔 + 手绘 | 相同 |
| 物理面积 | `面积 = 像素 × (边长 / 比例尺边长像素)²` | 相同 |

取食百分比本身与校准无关，两端口径一致。

## 开发与测试

核心算法（无 DOM 依赖）在 `index.html` 的 `<script id="core">` 块内，用 Node 自检：

```bash
node test_core.mjs
```

## 署名与许可

本工具是对 **LeafByte** 的移植与再实现。LeafByte 由 Zoe L. Getman-Pickering 等人开发（[TheBeruriahIncident/leafbyte](https://github.com/TheBeruriahIncident/leafbyte)，GPL-3.0），方法详见：

> Getman-Pickering ZL, et al. **LeafByte: A mobile application that measures leaf area and herbivory quickly and accurately.** *Methods in Ecology and Evolution*, 2020, 11:215–221. https://doi.org/10.1111/2041-210X.13340

本项目遵循与上游一致的 **[GPL-3.0](LICENSE)** 许可：任何人可自由使用、修改、分发，但分发（含修改后的版本）时须同样以 GPL-3.0 开源并提供源码。
