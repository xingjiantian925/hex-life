// CDP 测试：引擎实验室（邻居数视图 / 7 位掩码编辑器 / 引擎原理面板）
const http = require('http');
function getJSON(path) {
  return new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222' + path, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const targets = await getJSON('/json');
  const page = targets.find(t => t.type === 'page' && t.url.includes('hexlife.html') || t.url.includes('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (method, params) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id).res(m.result); pending.delete(m.id); } };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  await send('Runtime.enable');
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS 异常: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text));
    return r.result.value;
  };
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { cond ? (pass++, console.log('  ✔', name, extra || '')) : (fail++, console.log('  ✘', name, extra || '')); };
  const mouse = (type, x, y) => ev(`(() => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('${type}', { clientX: ${x}, clientY: ${y}, bubbles: true }));
    return true;
  })()`);

  await send('Page.enable');
  await send('Page.reload');
  await sleep(1500);

  // 1. 默认视图
  ok('默认视图为细胞状态，图例隐藏', await ev(`state.view`) === 'cells'
    && await ev(`getComputedStyle(document.getElementById('heatLegend')).display`) === 'none');

  // 2. 切到邻居数视图
  await ev(`document.querySelector('#viewSeg [data-v="neighbors"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  await sleep(120);
  ok('邻居数视图：state.view + 图例显示 + 热图已构建', await ev(`state.view`) === 'neighbors'
    && await ev(`getComputedStyle(document.getElementById('heatLegend')).display`) === 'flex'
    && await ev(`heatCanvas !== null`));

  // 3. 邻居数计算正确（单活格 60,60 → 其邻居应为 k=1 色 #16222e）
  const px = await ev(`(() => {
    makeClear();
    paintCell(60, 60, 1);
    rebuildHeat();
    const p = offsetToPixel(61, 60, s);
    const x = Math.round((ox + p.x) * dpr), y = Math.round((oy + p.y) * dpr);
    const d = heatCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  })()`);
  ok('单活格的邻居格子热图色 = k1 (#16222e)', JSON.stringify(px) === JSON.stringify([22, 34, 46, 255]), JSON.stringify(px));
  const px0 = await ev(`(() => {
    const p = offsetToPixel(58, 58, s);
    const x = Math.round((ox + p.x) * dpr), y = Math.round((oy + p.y) * dpr);
    const d = heatCanvas.getContext('2d').getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  })()`);
  ok('远离活格的格子热图透明（k=0 不画）', px0[3] === 0, JSON.stringify(px0));

  // 4. 悬停：引擎读数（活格 0 邻 → 死亡；死格 1 邻 → B1 未命中；双活格公共邻 → B2 命中）
  const hoverAt = async (c, r) => {
    const [mx, my] = await ev(`(() => {
      const p = offsetToPixel(${c}, ${r}, s);
      const rect = canvas.getBoundingClientRect();
      return [rect.left + ox + p.x, rect.top + oy + p.y];
    })()`);
    await mouse('mousemove', Math.round(mx), Math.round(my));
    return await ev(`stMsg.textContent`);
  };
  let m = await hoverAt(60, 60);
  ok('悬停活格(0邻) → 死亡（S0 未命中）', m.includes('悬停 (60,60)') && m.includes('死亡（S0 未命中）'), m);
  m = await hoverAt(61, 60);
  ok('悬停死格(1邻) → 仍死（B1 未命中）', m.includes('悬停 (61,60)') && m.includes('仍死（B1 未命中）'), m);
  await ev(`paintCell(61, 60, 1); rebuildHeat();`);
  m = await hoverAt(60, 61);
  ok('悬停死格(2邻，两活格公共邻) → 出生（B2 命中）', m.includes('悬停 (60,61)') && m.includes('出生（B2 命中）'), m);
  await mouse('mouseleave', 0, 0);
  ok('移出画布清除悬停', await ev(`hoverCell`) === null);

  // 5. 7 位掩码编辑器
  const mask0 = await ev(`(() => {
    const btns = [...document.querySelectorAll('#ruleMask button')];
    return { total: btns.length, on: btns.filter(b => b.classList.contains('on')).map(b => b.dataset.kind + b.dataset.k) };
  })()`);
  ok('掩码编辑器 14 格，B2/S35 亮 3 格', mask0.total === 14 && JSON.stringify(mask0.on.sort()) === JSON.stringify(['b2', 's3', 's5']), JSON.stringify(mask0));
  await ev(`(() => {
    const b = document.querySelector('#ruleMask button[data-kind="b"][data-k="3"]');
    b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`);
  ok('点 B3 → 规则变 B23/S35，输入框同步', await ev(`state.ruleStr`) === 'B23/S35' && await ev(`document.getElementById('ruleInput').value`) === 'B23/S35');
  await ev(`(() => {
    const b = document.querySelector('#ruleMask button[data-kind="b"][data-k="3"]');
    b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`);
  ok('再点 B3 复原 B2/S35', await ev(`state.ruleStr`) === 'B2/S35');
  await ev(`(() => {
    const s2 = document.querySelector('#ruleMask button[data-kind="s"][data-k="4"]');
    s2.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`);
  ok('点 S4 → B2/S345', await ev(`state.ruleStr`) === 'B2/S345');
  await ev(`document.querySelector('.chip[data-id="b2s35"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('点规则卡片后掩码编辑器同步回亮 3 格', (await ev(`[...document.querySelectorAll('#ruleMask button.on')].length`)) === 3);

  // 6. 引擎原理面板
  ok('引擎面板初始隐藏', await ev(`getComputedStyle(document.getElementById('enginePop')).display`) === 'none');
  await ev(`document.getElementById('engineAbout').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));`);
  const ep = await ev(`(() => {
    const p = document.getElementById('enginePop');
    const t = p.textContent;
    return { display: getComputedStyle(p).display, hasCube: t.includes('立方坐标'), hasMask: t.includes('7 位掩码'), hasVerify: t.includes('平移不变形状签名') };
  })()`);
  ok('页脚链接打开引擎面板（坐标/掩码/验证三节俱全）', ep.display === 'flex' && ep.hasCube && ep.hasMask && ep.hasVerify, JSON.stringify(ep));
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
  ok('Esc 关闭引擎面板', await ev(`getComputedStyle(document.getElementById('enginePop')).display`) === 'none');
  await ev(`document.getElementById('engineAbout').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));`);
  await ev(`document.getElementById('enginePop').querySelector('.ep-x').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('✕ 关闭引擎面板', await ev(`getComputedStyle(document.getElementById('enginePop')).display`) === 'none');

  // 7. 切回细胞状态
  await ev(`document.querySelector('#viewSeg [data-v="cells"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('切回细胞状态，图例隐藏', await ev(`state.view`) === 'cells'
    && await ev(`getComputedStyle(document.getElementById('heatLegend')).display`) === 'none');

  console.log(`\n${pass} 通过, ${fail} 失败`);
  ws.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
