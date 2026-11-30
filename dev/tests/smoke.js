// 针对从最终 HTML 提取的核心引擎的冒烟测试
const core = require('../hexcore.js');
let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; console.log('  ✔', name); } else { fail++; console.log('  ✘', name); } }

console.log('== parseRule ==');
ok('B2/S35', core.parseRule('B2/S35').ok && core.parseRule('B2/S35').birthMask === (1<<2) && core.parseRule('B2/S35').survMask === ((1<<3)|(1<<5)));
ok('B23/S345 重复数字', core.parseRule('B23/S345').ok && core.parseRule('B23/S345').birthMask === ((1<<2)|(1<<3)));
ok('B36/S245', core.parseRule('B36/S245').ok);
ok('非法 B7/S3 报错', !core.parseRule('B7/S3').ok);
ok('非法 b2/s35 报错', !core.parseRule('b2/s35').ok);
ok('空 B/S 报错', !core.parseRule('B/S').ok);
ok('B5/S2 允许', core.parseRule('B5/S2').ok);

console.log('== 像素 <-> 偏移 往返 ==');
let rt = true;
for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) {
  const p = core.offsetToPixel(c, r, 10);
  const [c2, r2] = core.pixelToOffset(p.x, p.y, 10);
  if (c2 !== c || r2 !== r) { rt = false; console.log('   mismatch', c, r, '->', c2, r2); }
}
ok('40×40 全部往返一致', rt);

console.log('== 随机与确定性 ==');
function mulberry32(a) { return function() { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const b1 = core.createBoard(60), b2 = core.createBoard(60);
const p1 = core.randomize(b1, 0.28, mulberry32(42));
core.randomize(b2, 0.28, mulberry32(42));
ok('同种子密度合理 (0.20–0.36)', p1/3600 > 0.20 && p1/3600 < 0.36);
const rule = core.parseRule('B2/S35');
for (let g = 0; g < 8; g++) { core.stepBoard(b1, rule.birthMask, rule.survMask); core.stepBoard(b2, rule.birthMask, rule.survMask); }
ok('同种子演化确定性', Buffer.compare(Buffer.from(b1.cells), Buffer.from(b2.cells)) === 0);
const b3 = core.createBoard(50);
core.randomize(b3, 0.3, mulberry32(7));
const d = b3.pop / 2500;
ok('密度 0.3 实际 ' + d.toFixed(3) + ' 在 0.22–0.38', d > 0.22 && d < 0.38);

console.log('== 图案预设（与 HTML 中完全相同）==');
const GLIDER = [[2,5],[2,3],[2,1],[4,4],[5,6],[4,0],[5,3],[6,5],[5,1],[7,2]];
const OSC6 = [[0,3],[0,1],[2,4],[2,0],[3,3],[3,1]];
const OSC12 = [[0,2],[1,4],[1,2],[1,3],[1,0],[1,1],[2,3],[3,4],[2,1],[3,2],[3,0],[4,2]];
const BLINK = [[0,0],[0,1]];
function sim(cells, gens, ruleStr) {
  const n = 30, b = core.createBoard(n);
  core.stampPattern(b, cells, 10, 10);
  const r = core.parseRule(ruleStr);
  const snap = () => { const s = []; for (let rr = 0; rr < n; rr++) for (let cc = 0; cc < n; cc++) if (b.cells[rr*n+cc]) { const [x, z] = core.offsetToCube(cc, rr); s.push(x+','+z); } return s; };
  const out = [snap()];
  for (let g = 1; g <= gens; g++) { core.stepBoard(b, r.birthMask, r.survMask); out.push(snap()); }
  return out;
}
const g = sim(GLIDER, 5, 'B2/S35');
let isGlider = false, T = null;
for (const a of g[0]) for (const c2 of g[5]) {
  const [x1, z1] = a.split(',').map(Number), [x2, z2] = c2.split(',').map(Number);
  const tx = x2-x1, tz = z2-z1;
  if (g[0].every(p => { const [a2, b2] = p.split(',').map(Number); return g[5].some(q => { const [c, d] = q.split(',').map(Number); return c-a2 === tx && d-b2 === tz; }); })) { isGlider = true; T = [tx, tz]; break; }
}
ok('滑翔机 5 代平移 ' + (T ? T.join(',') : '—'), isGlider && T !== null);
const o6 = sim(OSC6, 3, 'B2/S35');
ok('6 格振荡器 周期3', JSON.stringify(o6[0].sort()) === JSON.stringify(o6[3].sort()) && JSON.stringify(o6[0]) !== JSON.stringify(o6[1]));
const o12 = sim(OSC12, 3, 'B2/S35');
ok('12 格振荡器 周期3', JSON.stringify(o12[0].sort()) === JSON.stringify(o12[3].sort()) && JSON.stringify(o12[0]) !== JSON.stringify(o12[1]));
const bl = sim(BLINK, 2, 'B2/S35');
ok('2 格闪烁 周期2', JSON.stringify(bl[0].sort()) === JSON.stringify(bl[2].sort()) && JSON.stringify(bl[0]) !== JSON.stringify(bl[1]));

// ---------- 环面（循环边界）测试 ----------
// 1) setTorus 保留细胞状态
{
  const b = core.createBoard(20, false);
  core.stampPattern(b, GLIDER, 5, 5);
  const before = Array.from(b.cells);
  const popBefore = b.pop;
  core.setTorus(b, true);
  ok('setTorus 保留细胞与存活数', Array.from(b.cells).every((v, i) => v === before[i]) && b.pop === popBefore && b.torus === true);
}
// 2) 环面上角部细胞与对侧相互作用（单活细胞，B1/S1：6 邻居各诞生 1 格含 3 个回绕，自身 0 邻死亡）
{
  const n = 8, b = core.createBoard(n, true);
  const r = core.parseRule('B1/S1');
  b.cells[0 * n + 0] = 1; b.ages[0] = 1; b.pop = 1;
  core.stepBoard(b, r.birthMask, r.survMask);
  const live = new Set();
  for (let i = 0; i < n * n; i++) if (b.cells[i]) live.add(i);
  // (0,0) 的 6 邻居（odd-r，偶数行）：(1,0)(-1,0)(-1,-1)(0,-1)(-1,1)(0,1) → 回绕后
  // (1,0) (7,0) (7,7) (0,7) (7,1) (0,1)
  const expect = [[1,0],[7,0],[7,7],[0,7],[7,1],[0,1]].map(([c, rr]) => rr * n + c);
  const okSet = expect.length === live.size && expect.every(i => live.has(i));
  ok('环面回绕邻居正确（角部 6 邻居含 3 个回绕）', okSet && b.pop === 6, 'live=' + [...live].join(','));
}
// 3) 环面滑翔机永不衰减，且 120 代后精确回到初始形状
//    （12×12 环面商格：滑翔机速度 (0,1,-1)/5代 的完整周期为 120 代；图案横跨 c=6..11，真实跨越列边界）
{
  const n = 12, b = core.createBoard(n, true);
  // 锚点行偏移必须为偶数以避免 odd-r 剪切
  core.stampPattern(b, GLIDER, 4, 4);
  const r = core.parseRule('B2/S35');
  const cubes0 = () => { const s = []; for (let rr = 0; rr < n; rr++) for (let c = 0; c < n; c++) if (b.cells[rr*n+c]) { const [x, , z] = core.offsetToCube(c, rr); s.push(x + ',' + (z % n)); } return s.sort(); };
  const c0 = cubes0();
  let minPop = Infinity;
  for (let g = 1; g <= 120; g++) { core.stepBoard(b, r.birthMask, r.survMask); minPop = Math.min(minPop, b.pop); }
  const c120 = cubes0();
  ok('环面滑翔机 120 代环绕后精确回到初始形状（全程不衰亡）',
     JSON.stringify(c0) === JSON.stringify(c120) && minPop === 10, 'minPop=' + minPop);
}
// 4) 同一图案：环面 vs 非环面，远离边界处行为一致
{
  const bt = core.createBoard(30, true), bf = core.createBoard(30, false);
  core.stampPattern(bt, GLIDER, 12, 12);
  core.stampPattern(bf, GLIDER, 12, 12);
  const r = core.parseRule('B2/S35');
  for (let g = 0; g < 5; g++) { core.stepBoard(bt, r.birthMask, r.survMask); core.stepBoard(bf, r.birthMask, r.survMask); }
  ok('远离边界时环面与非环面演化一致',
     Array.from(bt.cells).every((v, i) => v === bf.cells[i]) && bt.pop === bf.pop);
}

console.log(`\n${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
