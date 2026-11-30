// CDP 测试：规则卡片左上角"？"角标 → 规则说明气泡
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

  await send('Page.enable');
  await send('Page.reload');
  await sleep(1500);

  // 1. 4 张卡片都有左上角"？"角标
  ok('4 个规则卡片各有一个 ? 角标', await ev(`document.querySelectorAll('.chip .chip-q').length`) === 4);
  const pos = await ev(`(() => {
    const chip = document.querySelector('.chip');
    const q = chip.querySelector('.chip-q');
    const cr = chip.getBoundingClientRect(), qr = q.getBoundingClientRect();
    return { leftDelta: qr.left - cr.left, topDelta: qr.top - cr.top };
  })()`);
  ok('角标位于卡片左上角（越界悬浮）', pos.leftDelta < 0 && pos.topDelta < 0, JSON.stringify(pos));

  // 2. 点击 ? → 气泡出现，内容正确
  const rule0 = await ev(`(() => {
    const chip = document.querySelector('.chip');
    chip.querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const p = document.getElementById('rulePop');
    return {
      visible: getComputedStyle(p).display !== 'none',
      hasGen: p.textContent.includes('B/S 记号'),
      hasRule: p.textContent.includes('B2/S35'),
      hasAbout: p.textContent.includes('周期 5 滑翔机'),
      inViewport: (() => { const r = p.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })(),
    };
  })()`);
  ok('点击 ? 弹出气泡（含 B/S 记号 + 该规则说明）', rule0.visible && rule0.hasGen && rule0.hasRule && rule0.hasAbout);
  ok('气泡在视口内', rule0.inViewport);

  // 3. 点 ? 不切换规则
  ok('点 ? 不切换规则（仍 B2/S35 且未误激活其他卡片）', await ev(`state.ruleStr`) === 'B2/S35'
    && await ev(`document.querySelectorAll('.chip.active').length`) === 1);

  // 4. 再点同一 ? → 关闭（toggle）
  await ev(`document.querySelector('.chip .chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('再点同一 ? 关闭气泡', await ev(`getComputedStyle(document.getElementById('rulePop')).display === 'none'`));

  // 5. 打开 B3/S245 气泡 → 点卡片主体 → 切换规则 + 气泡关闭
  await ev(`(() => {
    const chips = document.querySelectorAll('.chip');
    chips[3].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`);
  const r245 = await ev(`(() => {
    const p = document.getElementById('rulePop');
    const t = p.textContent;
    document.querySelectorAll('.chip')[3].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return { hadAbout: t.includes('15 万候选') && t.includes('图 2'), ruleNow: state.ruleStr, popClosed: getComputedStyle(p).display === 'none' };
  })()`);
  ok('B3/S245 气泡含搜索结论与图2诚实说明', r245.hadAbout);
  ok('点卡片主体切换规则并关闭气泡', r245.ruleNow === 'B3/S245' && r245.popClosed);

  // 6. 打开气泡 → 点画布外部 → 关闭
  await ev(`document.querySelectorAll('.chip')[0].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('再次可打开（B2/S35）', await ev(`getComputedStyle(document.getElementById('rulePop')).display !== 'none'`));
  await ev(`canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: 700, clientY: 300, button: 0, bubbles: true }));`);
  ok('点击画布外部关闭气泡', await ev(`getComputedStyle(document.getElementById('rulePop')).display === 'none'`));

  // 7. Esc 关闭
  await ev(`document.querySelectorAll('.chip')[1].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));`);
  ok('Esc 关闭气泡', await ev(`getComputedStyle(document.getElementById('rulePop')).display === 'none'`));

  // 8. ✕ 关闭
  await ev(`document.querySelectorAll('.chip')[1].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  await ev(`document.querySelector('#rulePop .rp-x').dispatchEvent(new MouseEvent('click', { bubbles: true }));`);
  ok('✕ 按钮关闭气泡', await ev(`getComputedStyle(document.getElementById('rulePop')).display === 'none'`));

  // 9. 切换卡片时气泡跟随换内容
  await ev(`(() => {
    document.querySelectorAll('.chip')[0].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  })()`);
  const swap = await ev(`(() => {
    document.querySelectorAll('.chip')[2].querySelector('.chip-q').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const p = document.getElementById('rulePop');
    return { visible: getComputedStyle(p).display !== 'none', hasB3S23: p.textContent.includes('B3/S23') && p.textContent.includes('方形格'), single: document.querySelectorAll('#rulePop').length === 1 };
  })()`);
  ok('换卡片 ? 气泡跟随换内容（B3/S23 含方形格对比说明）', swap.visible && swap.hasB3S23 && swap.single);

  console.log(`\n${pass} 通过, ${fail} 失败`);
  ws.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
