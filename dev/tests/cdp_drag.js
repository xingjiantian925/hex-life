// 图案拖放 浏览器端到端测试
const http = require('http');
const getJSON = (p) => new Promise((res, rej) => http.get("http://127.0.0.1:9222" + p, r => { let d = ""; r.on("data", c => d += c); r.on("end", () => res(JSON.parse(d))); }).on("error", rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const t = await getJSON('/json');
  const page = t.find(x => x.type === 'page' && x.url.includes('hexlife.html') || x.url.includes('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  const send = (m, p) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } };
  await new Promise(r => { ws.onopen = r; });
  await send('Runtime.enable');
  const ev = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result.value;
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { c ? (pass++, console.log('  ✔', n, x || '')) : (fail++, console.log('  ✘', n, x || '')); };

  await ev(`send ? null : 0`); // noop
  await ev(`state.running = false; makeClear();`);

  // --- 拖放滑翔机到 (30,30) ---
  const btn = await ev(`(() => { const r = document.querySelectorAll('.pat')[0].getBoundingClientRect(); return r.left + ',' + r.top; })()`);
  const [bx, by] = btn.split(',').map(Number);
  const target = await ev(`(() => { const p = offsetToPixel(30, 30, s); const r = canvas.getBoundingClientRect(); return (r.left + ox + p.x) + ',' + (r.top + oy + p.y); })()`);
  const [tx, ty] = target.split(',').map(Number);

  await ev(`(() => {
    const b = document.querySelectorAll('.pat')[0];
    b.dispatchEvent(new PointerEvent('pointerdown', { clientX: ${bx + 10}, clientY: ${by + 10}, button: 0, pointerId: 7, bubbles: true }));
    return patDrag !== null && patDrag.active === false;
  })()`).then(v => ok('pointerdown 进入拖放待激活态', v === true));

  await ev(`(() => {
    const b = document.querySelectorAll('.pat')[0];
    b.dispatchEvent(new PointerEvent('pointermove', { clientX: ${bx + 40}, clientY: ${by + 40}, pointerId: 7, bubbles: true }));
    return patDrag.active === true && patGhost.style.display === 'block';
  })()`).then(v => ok('移动 6px 后激活拖放（幽灵提示出现）', v === true));

  await ev(`(() => {
    const b = document.querySelectorAll('.pat')[0];
    b.dispatchEvent(new PointerEvent('pointermove', { clientX: ${tx}, clientY: ${ty}, pointerId: 7, bubbles: true }));
    return JSON.stringify(patDrag.cell);
  })()`).then(v => ok('指针移到画布上记录目标格', v === '[30,30]', 'cell=' + v));

  await ev(`(() => {
    const b = document.querySelectorAll('.pat')[0];
    b.dispatchEvent(new PointerEvent('pointerup', { clientX: ${tx}, clientY: ${ty}, pointerId: 7, bubbles: true }));
    return state.board.pop;
  })()`).then(v => ok('松手后放置 10 格滑翔机', v === 10, 'pop=' + v));

  // 验证放置位置 = 以 (30,30) 为中心的锚点
  const placed = await ev(`JSON.stringify((() => { const n = state.n, s = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (state.board.cells[r*n+c]) { const [x, , z] = offsetToCube(c, r); s.push(x + ',' + z); } return s.sort(); })())`);
  const expect = await ev(`JSON.stringify((() => { const [ac, ar] = computeAnchor(PATTERNS[0], 30, 30); const s = []; for (const [c, r] of PATTERNS[0].cells) { const [x, , z] = offsetToCube(ac + c, ar + r); s.push(x + ',' + z); } return s.sort(); })())`);
  ok('拖放落点 = 以指针格为中心的图案', placed === expect);

  // --- 拖到画布外松手 → 取消 ---
  await ev(`makeClear();`);
  await ev(`(() => {
    const b = document.querySelectorAll('.pat')[1];
    b.dispatchEvent(new PointerEvent('pointerdown', { clientX: ${bx + 10}, clientY: ${by + 10}, button: 0, pointerId: 8, bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointermove', { clientX: ${bx + 50}, clientY: ${by + 50}, pointerId: 8, bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointerup', { clientX: ${bx + 50}, clientY: ${by + 50}, pointerId: 8, bubbles: true }));
    return state.board.pop;
  })()`).then(v => ok('拖回侧栏松手 = 取消（pop 保持 0）', v === 0, 'pop=' + v));

  // --- 普通点击 = 放棋盘中心（n=120 → 中心 (60,60) 区域）---
  await sleep(120); // 等待拖放后的 click 抑制窗口（60ms）结束
  await ev(`[...document.querySelectorAll('.pat')].find(b => b.textContent.includes('2 格闪烁')).click();`);
  await sleep(80);
  const centerPop = await ev(`state.board.pop`);
  ok('普通点击图案仍放中心（2 格闪烁）', centerPop === 2, 'pop=' + centerPop);

  console.log(`\n${pass} 通过, ${fail} 失败`);
  ws.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
