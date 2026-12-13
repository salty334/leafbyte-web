import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// 抽取 <script id="core">…</script> 内的核心算法
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.error('未找到核心算法脚本'); process.exit(1); }
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const Core = sandbox.LeafByteCore;
if (!Core) { console.error('LeafByteCore 未导出'); process.exit(1); }

function buildImage(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y);
    const o = (y * w + x) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return data;
}

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  ✓', msg); }
  else { fail++; console.error('  ✗', msg); }
}

console.log('测试1: 合成图像 (白底 + 叶片 + 2孔 + 4比例尺点)');
{
  const w = 200, h = 200;
  const WHITE = [255, 255, 255], DARK = [30, 80, 30], BLACK = [0, 0, 0];
  const data = buildImage(w, h, (x, y) => {
    if (x >= 10 && x <= 13 && (y >= 10 && y <= 13)) return BLACK;
    if (x >= 190 && x <= 193 && (y >= 10 && y <= 13)) return BLACK;
    if (x >= 10 && x <= 13 && (y >= 190 && y <= 193)) return BLACK;
    if (x >= 190 && x <= 193 && (y >= 190 && y <= 193)) return BLACK;
    if (x >= 40 && x <= 160 && y >= 40 && y <= 160) {
      if (x >= 60 && x <= 90 && y >= 60 && y <= 90) return WHITE;   // 孔1
      if (x >= 120 && x <= 140 && y >= 70 && y <= 110) return WHITE; // 孔2
      return DARK;
    }
    return WHITE;
  });

  const hist = Core.lumaHistogram(data, w, h);
  const otsu = Core.otsuThreshold(hist);
  ok(otsu > 58 && otsu <= 255, `Otsu 阈值分离暗/亮 (${otsu})`);

  const mask = Core.thresholdMask(data, w, h, otsu, false);
  const comp = Core.labelComponents(mask, w, h);
  const st = Core.extractStructures(comp, w, h, 6);

  const leafExpect = 121 * 121 - (31 * 31) - (21 * 41); // 12819
  const holeExpect = 961 + 861; // 1822

  ok(st.leaf != null, '找到叶片');
  ok(st.leaf && st.leaf.size === leafExpect, `叶片像素 ${st.leaf && st.leaf.size} == ${leafExpect}`);
  ok(st.holes.length === 2, `孔数 ${st.holes.length} == 2`);
  const holeSum = st.holes.reduce((s, e) => s + e.size, 0);
  ok(holeSum === holeExpect, `孔总像素 ${holeSum} == ${holeExpect}`);
  ok(st.scaleDots.length === 4, `比例尺点数 ${st.scaleDots.length} == 4`);

  const areas = Core.computeAreas(st.role, mask, null, null, w, h);
  ok(areas.leafPx === leafExpect, `standardPx ${areas.leafPx} == ${leafExpect}`);
  ok(areas.consumedPx === holeExpect, `consumedPx ${areas.consumedPx} == ${holeExpect}`);
  ok(areas.totalPx === 14641, `totalPx ${areas.totalPx} == 14641`);
  const pct = holeExpect / 14641 * 100;
  ok(Math.abs(areas.percent - pct) < 1e-9, `percent ${areas.percent.toFixed(3)} == ${pct.toFixed(3)}`);

  const side = Core.scaleSideFromDots([{ x: 10, y: 10 }, { x: 190, y: 10 }, { x: 10, y: 190 }, { x: 190, y: 190 }]);
  ok(Math.abs(side - 180) < 1e-9, `比例尺边长 ${side} == 180`);
}

console.log('测试2: 黑底反转');
{
  const w = 100, h = 100;
  const data = buildImage(w, h, (x, y) => (x >= 30 && x <= 70 && y >= 30 && y <= 70) ? [220, 220, 220] : [10, 10, 10]);
  const hist = Core.lumaHistogram(data, w, h);
  const otsu = Core.otsuThreshold(hist);
  const mask = Core.thresholdMask(data, w, h, otsu, true);
  const comp = Core.labelComponents(mask, w, h);
  const st = Core.extractStructures(comp, w, h, 6);
  ok(st.leaf && st.leaf.size === 41 * 41, `黑底亮叶 ${st.leaf && st.leaf.size} == 1681`);
}

console.log('测试3: 边缘线补齐缺刻(画一条线, 缺口自动填充)');
{
  const w = 100, h = 100;
  const WHITE = [255, 255, 255], DARK = [30, 80, 30];
  // 叶片 x[30,90] y[30,70]; 顶部中央缺刻 x[50,70] y[30,40](开放于上缘)
  const data = buildImage(w, h, (x, y) => {
    if (x >= 30 && x <= 90 && y >= 30 && y <= 70) {
      if (x >= 50 && x <= 70 && y >= 30 && y <= 40) return WHITE; // 缺刻
      return DARK;
    }
    return WHITE;
  });
  const otsu = Core.otsuThreshold(Core.lumaHistogram(data, w, h));
  const autoMask = Core.thresholdMask(data, w, h, otsu, false);

  // 未画线时: 缺刻与外缘背景连通, 不算孔
  let st0 = Core.extractStructures(Core.labelComponents(autoMask, w, h), w, h, 6);
  ok(st0.holes.length === 0, `画线前无孔 (${st0.holes.length} == 0)`);

  // 沿缺刻上缘画一条线 (y=30, x[50,70])
  const drawMask = new Uint8Array(w * h);
  for (let x = 50; x <= 70; x++) drawMask[30 * w + x] = 1;

  const combined = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) combined[i] = autoMask[i] | drawMask[i];
  const st = Core.extractStructures(Core.labelComponents(combined, w, h), w, h, 6);
  const areas = Core.computeAreas(st.role, autoMask, drawMask, null, w, h);

  const autoLeaf = 61 * 41 - 21 * 11; // 2501 - 231 = 2270
  const linePx = 21;                  // 补画线本身
  const notchPx = 21 * 10;            // 被封住的缺口 = 210
  ok(areas.leafPx === autoLeaf, `standardPx ${areas.leafPx} == ${autoLeaf}`);
  ok(areas.drawingPx === linePx, `drawingPx(线) ${areas.drawingPx} == ${linePx}`);
  ok(areas.holePx === notchPx, `holePx(缺口) ${areas.holePx} == ${notchPx}`);
  ok(areas.consumedPx === linePx + notchPx, `consumedPx ${areas.consumedPx} == ${linePx + notchPx}`);
  ok(areas.totalPx === 61 * 41, `totalPx ${areas.totalPx} == 2501`);
}

console.log('测试4: 擦除排除 / 涂抹在已有叶片上无副作用');
{
  const w = 100, h = 100;
  const data = buildImage(w, h, (x, y) => (x >= 30 && x <= 70 && y >= 30 && y <= 70) ? [30, 80, 30] : [255, 255, 255]);
  const otsu = Core.otsuThreshold(Core.lumaHistogram(data, w, h));
  const autoMask = Core.thresholdMask(data, w, h, otsu, false);
  const st = Core.extractStructures(Core.labelComponents(autoMask, w, h), w, h, 6);

  // 在叶片内部涂抹(已有叶片的像素): 不改变任何结果
  const drawInside = new Uint8Array(w * h);
  for (let y = 40; y < 50; y++) for (let x = 40; x < 50; x++) drawInside[y * w + x] = 1;
  const a1 = Core.computeAreas(st.role, autoMask, drawInside, null, w, h);
  ok(a1.leafPx === 41 * 41 && a1.drawingPx === 0 && a1.consumedPx === 0, '涂抹已有叶片无副作用');

  // 擦除叶片一角: 从叶片中排除
  const exclude = new Uint8Array(w * h);
  for (let y = 30; y < 40; y++) for (let x = 30; x < 40; x++) exclude[y * w + x] = 1;
  const a2 = Core.computeAreas(st.role, autoMask, null, exclude, w, h);
  ok(a2.leafPx === 41 * 41 - 100, `擦除后 standardPx ${a2.leafPx} == 1581`);
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
