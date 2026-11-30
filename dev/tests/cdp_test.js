// CDP 端到端测试：在真实页面里验证交互逻辑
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
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id; pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id).res(m.result); pending.delete(m.id); }
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  await send('Runtime.enable');
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS 异常: ' + JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails.text));
    return r.result.value;
  };
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { cond ? (pass++, console.log('  ✔', name, extra || '')) : (fail++, console.log('  ✘', name, extra || '')); };

  // 0. 重新加载页面，排除之前测试运行的残留状态
  await send('Page.enable');
  await send('Page.reload');
  await sleep(1500);

  // 1. 初始状态：空棋盘、暂停、默认循环边界
  ok('初始规则 B2/S35', await ev(`state.ruleStr`) === 'B2/S35');
  ok('空棋盘启动（0 存活、暂停）', await ev(`state.board.pop === 0 && state.running === false`));
  ok('默认棋盘 120×120', await ev(`state.n`) === 120 && await ev(`state.board.n`) === 120);
  ok('默认循环环绕边界', await ev(`state.torus === true && state.board.torus === true`));
  await ev(`state.running = false; makeClear(); makeRandom();`);
  ok('28% 密度随机盘 pop 合理', await ev(`state.board.pop > 2800 && state.board.pop < 4800`), `pop=${await ev('state.board.pop')}`);

  // 2. 滑翔机按钮 → 放置 → 5 代平移（先清空，避免残留细胞污染）
  await ev(`makeClear();`);
  await ev(`document.querySelectorAll('.pat')[0].click();`);
  ok('点击「滑翔机」放置 10 格', await ev(`state.board.pop`) === 10, `pop=${await ev('state.board.pop')}`);
  const g0 = await ev(`(() => { const n = state.board.n, s = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (state.board.cells[r*n+c]) { const [x, , z] = offsetToCube(c, r); s.push(x + ',' + z); } return s; })()`);
  for (let i = 0; i < 5; i++) await ev(`doStep();`);
  const g5 = await ev(`(() => { const n = state.board.n, s = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (state.board.cells[r*n+c]) { const [x, , z] = offsetToCube(c, r); s.push(x + ',' + z); } return s; })()`);
  // 平移校验放在 Node 侧做（避免页内表达式歧义）
  const T = (() => {
    for (const a of g0) for (const b of g5) {
      const [x1, z1] = a.split(',').map(Number), [x2, z2] = b.split(',').map(Number);
      const tx = x2 - x1, tz = z2 - z1;
      if (g0.every(p => { const [a2, b2] = p.split(',').map(Number); return g5.some(q => { const [c, d] = q.split(',').map(Number); return c - a2 === tx && d - b2 === tz; }); })) return [tx, tz];
    }
    return null;
  })();
  if (T === null) { console.log('   g0 =', JSON.stringify(g0)); console.log('   g5 =', JSON.stringify(g5)); }
  ok('真实页面中滑翔机 5 代后平移 1 格', T !== null, `T=${JSON.stringify(T)}`);
  ok('世代计数 = 5', await ev(`state.gen`) === 5);

  // 3. 截图（滑翔机状态）
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(require('path').join(__dirname, '..', '..', 'docs', 'glider-trace.png'), Buffer.from(shot.data, 'base64'));

  // 4. 规则切换
  await ev(`document.querySelectorAll('.chip')[2].click();`);
  ok('点击 B3/S23 芯片生效', await ev(`state.ruleStr`) === 'B3/S23' && await ev(`state.birthMask`) === (1 << 3));
  await ev(`document.getElementById('ruleInput').value = 'B44/S12'; document.getElementById('ruleApply').click();`);
  ok('自定义 B44/S12 解析（去重排序 → B4/S12）', await ev(`state.ruleStr`) === 'B4/S12' && await ev(`state.birthMask`) === (1 << 4));
  await ev(`document.getElementById('ruleInput').value = 'B9/S3'; document.getElementById('ruleApply').click();`);
  ok('非法规则 B9/S3 被拒绝并保留原规则', await ev(`state.ruleStr`) === 'B4/S12' && (await ev(`document.getElementById('ruleErr').textContent`)).includes('格式'));
  await ev(`document.getElementById('ruleInput').value = 'B2/S35'; document.getElementById('ruleApply').click();`);

  // 5. 棋盘大小切换
  await ev(`(() => { const si = document.getElementById('size'); si.value = '40'; si.dispatchEvent(new Event('change')); })();`);
  ok('n 改为 40：重建棋盘并重新随机', await ev(`state.n`) === 40 && await ev(`state.board.n`) === 40 && await ev(`state.board.pop > 200`), `pop=${await ev('state.board.pop')}`);
  await ev(`(() => { const si = document.getElementById('size'); si.value = '60'; si.dispatchEvent(new Event('change')); })();`);

  // 6. 随机按钮 + 密度
  await ev(`document.getElementById('density').value = '50'; document.getElementById('density').dispatchEvent(new Event('input'));`);
  await ev(`document.getElementById('btnRandom').click();`);
  const d50 = await ev(`state.board.pop / (state.n * state.n)`);
  ok('50% 密度随机（实际 ' + d50.toFixed(3) + '）', d50 > 0.42 && d50 < 0.58);
  await ev(`document.getElementById('density').value = '10'; document.getElementById('density').dispatchEvent(new Event('input'));`);
  await ev(`makeRandom();`);
  const d10 = await ev(`state.board.pop / (state.n * state.n)`);
  ok('10% 密度随机（实际 ' + d10.toFixed(3) + '）', d10 > 0.05 && d10 < 0.15);

  // 7. 清空 / 单步 / 播放暂停
  await ev(`document.getElementById('btnClear').click();`);
  ok('清空后 pop=0 且世代归零', await ev(`state.board.pop === 0 && state.gen === 0`));
  await ev(`[...document.querySelectorAll('.pat')].find(b => b.textContent.includes('2 格闪烁')).click();`);
  await ev(`document.getElementById('btnStep').click();`);
  ok('2 格闪烁放置后单步（pop=2）', await ev(`state.board.pop`) === 2 && await ev(`state.gen`) === 1);
  await sleep(600);
  ok('暂停状态下世代冻结（单步后仍为 1）', await ev(`state.gen`) === 1);
  await ev(`document.getElementById('btnPlay').click();`);
  ok('点击播放恢复运行', await ev(`state.running`) === true);
  await sleep(800);
  ok('恢复运行后世代增长', await ev(`state.gen`) > 1, `gen=${await ev('state.gen')}`);
  await ev(`document.getElementById('btnPlay').click();`);
  ok('再次点击暂停', await ev(`state.running`) === false);
  const gNow = await ev(`state.gen`);
  await sleep(600);
  ok('暂停后世代冻结', await ev(`state.gen`) === gNow);

  // 7b. 边界模式：切换保留状态 + 环面回绕行为
  await ev(`makeClear(); makeRandom();`);
  const beforeCells = await ev(`Array.from(state.board.cells)`);
  const beforePop = await ev(`state.board.pop`);
  await ev(`document.querySelector('#torusSeg button[data-v="0"]').click();`);
  const afterCells = await ev(`JSON.stringify(Array.from(state.board.cells))`);
  ok('切到死亡边界：细胞状态完整保留', afterCells === JSON.stringify(beforeCells) && await ev(`state.board.pop`) === beforePop && await ev(`state.board.torus`) === false);
  await ev(`document.querySelector('#torusSeg button[data-v="1"]').click();`);
  ok('切回循环边界', await ev(`state.board.torus`) === true && await ev(`state.board.pop`) === beforePop);
  // 环面回绕：24×24 上角部单活细胞 + B1/S1 → 恰好 6 邻居诞生（含 3 个回绕格），自身 0 邻死亡
  await ev(`(() => { const si = document.getElementById('size'); si.value = '24'; si.dispatchEvent(new Event('change')); })();`);
  await ev(`makeClear(); state.board.cells[0] = 1; state.board.ages[0] = 1; state.board.pop = 1; state.gen = 0;`);
  await ev(`document.getElementById('ruleInput').value = 'B1/S1'; document.getElementById('ruleApply').click();`);
  await ev(`doStep();`);
  const wrapOk = await ev(`(() => {
    const n = state.n, live = new Set();
    for (let i = 0; i < n * n; i++) if (state.board.cells[i]) live.add(i);
    const expect = [[1,0],[23,0],[23,23],[0,23],[23,1],[0,1]].map(([c, r]) => r * n + c);
    return live.size === expect.length && expect.every(i => live.has(i));
  })()`);
  ok('真实页面环面回绕：角部 6 邻居含 3 个回绕格', wrapOk === true);
  await ev(`document.getElementById('ruleInput').value = 'B2/S35'; document.getElementById('ruleApply').click();`);
  await ev(`(() => { const si = document.getElementById('size'); si.value = '120'; si.dispatchEvent(new Event('change')); })();`);

  // 8. 鼠标绘画模拟
  await ev(`makeClear();`);
  const paint = await ev(`(() => {
    const rect = canvas.getBoundingClientRect();
    const n = state.n;
    const p = offsetToPixel(30, 30, s);
    const e = { clientX: rect.left + ox + p.x, clientY: rect.top + oy + p.y, button: 0, shiftKey: false, preventDefault() {} };
    canvas.dispatchEvent(new MouseEvent('mousedown', e));
    window.dispatchEvent(new MouseEvent('mouseup'));
    return state.board.cells[30 * n + 30] === 1;
  })()`);
  ok('鼠标点击落子（左键画活格）', paint === true);
  const erase = await ev(`(() => {
    const rect = canvas.getBoundingClientRect();
    const p = offsetToPixel(30, 30, s);
    const e = { clientX: rect.left + ox + p.x, clientY: rect.top + oy + p.y, button: 2, shiftKey: false, preventDefault() {} };
    canvas.dispatchEvent(new MouseEvent('mousedown', e));
    window.dispatchEvent(new MouseEvent('mouseup'));
    return state.board.cells[30 * state.n + 30] === 0 && state.board.pop === 0;
  })()`);
  ok('右键擦除（pop 回到 0）', erase === true);

  console.log(`\n${pass} 通过, ${fail} 失败`);
  ws.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
