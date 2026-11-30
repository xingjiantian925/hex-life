/* ===== HexCore — 六边形网格元胞自动机核心（纯函数，无 DOM 依赖） =====
 * 尖顶（pointy-top）六边形，odd-r 偏移坐标：偶数行对齐，奇数行向右平移半格。
 * 棋盘为 n×n 的矩形六边形区域。边界模式两种：
 *   - torus=false（默认）：边界外视为永久死亡的细胞；
 *   - torus=true：环面（循环）边界，顶部出去从底部回来，左侧出去从右侧回来。
 * 规则采用 B/S 记法（如 B2/S35）：B 集合中的邻居数使死细胞诞生，
 * S 集合中的邻居数使活细胞存活。每个六边形细胞恰好有 6 个邻居。
 */
'use strict';

const SQRT3 = Math.sqrt(3);

/* ---------- 坐标 ---------- */

// odd-r 偏移坐标 -> 立方坐标 [x, y, z]（x+y+z=0）
function offsetToCube(col, row) {
  const x = col - (row - (row & 1)) / 2;
  const z = row;
  return [x, -x - z, z];
}

// 立方坐标 [x, z] -> odd-r 偏移坐标 [col, row]
function cubeToOffset(x, z) {
  return [x + (z - (z & 1)) / 2, z];
}

// 六边形的 6 个邻居方向（立方坐标）
const CUBE_DIRS = [
  [1, -1, 0], [1, 0, -1], [0, 1, -1],
  [-1, 1, 0], [-1, 0, 1], [0, -1, 1],
];

// (col,row) 的 6 个邻居的偏移坐标（可能越界，由调用方判断）
function neighborOffsets(col, row) {
  const [x, y, z] = offsetToCube(col, row);
  return [
    cubeToOffset(x + 1, z),     // (1,-1,0)
    cubeToOffset(x + 1, z - 1), // (1,0,-1)
    cubeToOffset(x, z - 1),     // (0,1,-1)
    cubeToOffset(x - 1, z),     // (-1,1,0)
    cubeToOffset(x - 1, z + 1), // (-1,0,1)
    cubeToOffset(x, z + 1),     // (0,-1,1)
  ];
}

// 偏移坐标 -> 像素中心（尖顶六边形，s 为外接圆半径）
function offsetToPixel(col, row, s) {
  const [x, y, z] = offsetToCube(col, row);
  return { x: s * SQRT3 * (x + z / 2), y: s * 1.5 * z };
}

// 像素 -> 分数轴向坐标 (q,r)；q = cube.x, r = cube.z
function pixelToAxial(px, py, s) {
  const q = (SQRT3 / 3 * px - 1 / 3 * py) / s;
  const r = (2 / 3 * py) / s;
  return [q, r];
}

// 分数轴向坐标 -> 最近轴向坐标（立方取整）
function axialRound(q, r) {
  const x = q, z = r, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return [rx, rz]; // 轴向 (q, r)
}

// 像素 -> 偏移坐标 [col, row]
function pixelToOffset(px, py, s) {
  const [q, r] = axialRound(...pixelToAxial(px, py, s));
  return cubeToOffset(q, r);
}

/* ---------- 棋盘 ---------- */

function createBoard(n, torus = false) {
  const b = {
    n,
    torus,
    cells: new Uint8Array(n * n),
    next: new Uint8Array(n * n),
    ages: new Uint16Array(n * n),
    nextAges: new Uint16Array(n * n),
    nbIdx: new Int32Array(n * n * 6),
    pop: 0,
  };
  buildNeighbors(b);
  return b;
}

// 预计算每个细胞的 6 个邻居的线性索引。
// 非环面：越界邻居为 -1（死亡边界）；环面：坐标模 n 回绕（偏移量恒在 ±1 内，单次修正即可）。
function buildNeighbors(b) {
  const { n, nbIdx, torus } = b;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const off = neighborOffsets(col, row);
      const base = (row * n + col) * 6;
      for (let k = 0; k < 6; k++) {
        let nc = off[k][0], nr = off[k][1];
        if (torus) {
          if (nc < 0) nc += n; else if (nc >= n) nc -= n;
          if (nr < 0) nr += n; else if (nr >= n) nr -= n;
          nbIdx[base + k] = nr * n + nc;
        } else {
          nbIdx[base + k] = (nc >= 0 && nc < n && nr >= 0 && nr < n) ? nr * n + nc : -1;
        }
      }
    }
  }
}

// 切换环面模式，保留现有细胞状态（仅重建邻居表）
function setTorus(b, torus) {
  b.torus = torus;
  buildNeighbors(b);
}

function inBounds(b, col, row) {
  return col >= 0 && col < b.n && row >= 0 && row < b.n;
}

// 推进一代，返回新的存活数
function stepBoard(b, birthMask, survMask) {
  const { n, cells, next, ages, nextAges, nbIdx } = b;
  const total = n * n;
  let pop = 0;
  for (let i = 0; i < total; i++) {
    const base = i * 6;
    let c = 0;
    for (let k = 0; k < 6; k++) {
      const j = nbIdx[base + k];
      if (j >= 0) c += cells[j];
    }
    const alive = cells[i] === 1;
    const live = alive ? ((survMask >>> c) & 1) : ((birthMask >>> c) & 1);
    next[i] = live;
    nextAges[i] = live ? (alive ? Math.min(ages[i] + 1, 65535) : 1) : 0;
    if (live) pop++;
  }
  // 交换
  b.cells = next; b.next = cells;
  b.ages = nextAges; b.nextAges = ages;
  b.pop = pop;
  return pop;
}

/* ---------- 规则 ---------- */

// 解析 "B2/S35" 形式规则；返回 {ok, birthMask, survMask, error}
function parseRule(str) {
  const m = /^B([0-6]*)\/S([0-6]*)$/.exec(String(str).trim());
  if (!m) return { ok: false, error: '格式应为 B…/S…，例如 B2/S35（数字 0–6，可重复或留空）' };
  const birthMask = [...new Set(m[1].split(''))].reduce((a, d) => a | (1 << +d), 0);
  const survMask = [...new Set(m[2].split(''))].reduce((a, d) => a | (1 << +d), 0);
  if (birthMask === 0 && survMask === 0) return { ok: false, error: 'B 和 S 至少各需要一个数字' };
  return { ok: true, birthMask, survMask };
}

/* ---------- 初始图案 ---------- */

// 随机填充：按密度 density(0..1) 在每个细胞独立地放置活细胞
function randomize(b, density, rnd = Math.random) {
  b.cells.fill(0);
  b.ages.fill(0);
  let pop = 0;
  for (let i = 0; i < b.cells.length; i++) {
    if (rnd() < density) { b.cells[i] = 1; b.ages[i] = 1; pop++; }
  }
  b.next.fill(0);
  b.nextAges.fill(0);
  b.pop = pop;
  return pop;
}

function clearBoard(b) {
  b.cells.fill(0);
  b.next.fill(0);
  b.ages.fill(0);
  b.nextAges.fill(0);
  b.pop = 0;
}

// 放置图案：cells 为相对锚点 [col,row] 的列表；返回实际放置的细胞数
function stampPattern(b, cells, anchorCol, anchorRow) {
  // 先清空图案覆盖的矩形区域
  let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
  for (const [c, r] of cells) {
    if (c < minC) minC = c; if (c > maxC) maxC = c;
    if (r < minR) minR = r; if (r > maxR) maxR = r;
  }
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const cc = anchorCol + c, rr = anchorRow + r;
      if (inBounds(b, cc, rr)) { b.cells[rr * b.n + cc] = 0; b.ages[rr * b.n + cc] = 0; }
    }
  }
  let pop = 0;
  for (const [c, r] of cells) {
    const cc = anchorCol + c, rr = anchorRow + r;
    if (inBounds(b, cc, rr)) { b.cells[rr * b.n + cc] = 1; b.ages[rr * b.n + cc] = 1; }
  }
  b.next.fill(0);
  b.nextAges.fill(0);
  for (let i = 0; i < b.cells.length; i++) pop += b.cells[i];
  b.pop = pop;
  return pop;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SQRT3, offsetToCube, cubeToOffset, CUBE_DIRS, neighborOffsets,
    offsetToPixel, pixelToAxial, axialRound, pixelToOffset,
    createBoard, buildNeighbors, setTorus, inBounds, stepBoard,
    parseRule, randomize, clearBoard, stampPattern,
  };
}
