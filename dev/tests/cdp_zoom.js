// CDP 测试：滚轮缩放 + 右键拖动平移 + 左键拖动画线 + 缩放下单击落子 + 缩放下拖放 + 双击复位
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

  await send('Page.enable');
  await send('Page.reload');
  await sleep(1500);
  await ev(`makeClear(); setRunning(false);`);

  // --- 1. 初始状态 ---
  const init = await ev(`JSON.stringify(cam)`);
  ok('初始相机 {0,0,1}', init === '{"x":0,"y":0,"zoom":1}', init);
  ok('缩放显示 100%', await ev(`document.getElementById('stZoom').textContent`) === '100%');

  // --- 2. 滚轮放大（以画布中心为指针）---
  const rect = await ev(`(() => { const r = canvas.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height }; })()`);
  const cx = rect.left + rect.w / 2, cy = rect.top + rect.h / 2;
  await ev(`(() => {
    for (let i = 0; i < 10; i++) canvas.dispatchEvent(new WheelEvent('wheel', { clientX: ${cx}, clientY: ${cy}, deltaY: -100, bubbles: true, cancelable: true }));
    return true;
  })()`);
  let cam1 = await ev(`({ x: cam.x, y: cam.y, z: cam.zoom })`);
  const expectZ = Math.pow(1.0015, 1000); // 10 次 × deltaY -100
  ok('滚轮放大后 zoom=' + cam1.z.toFixed(2) + '（期望 ' + expectZ.toFixed(2) + '）', Math.abs(cam1.z - expectZ) < 1e-9);
  ok('缩放显示同步', await ev(`document.getElementById('stZoom').textContent`) === Math.round(cam1.z * 100) + '%');
  // 指针锚定：缩放前后指针下的 base 坐标点不变。
  // 注意：合成 WheelEvent 的 clientX/clientY 被 Chrome 截断为整数，读取实际生效值作基准
  const mxEff = await ev(`new WheelEvent('wheel', { clientX: ${cx} }).clientX`) - rect.left;
  const myEff = await ev(`new WheelEvent('wheel', { clientY: ${cy} }).clientY`) - rect.top;
  const basePt = await ev(`(() => {
    const [bx, by] = baseOfScreen(${mxEff}, ${myEff});
    return [bx, by];
  })()`);
  ok('缩放锚定：指针下 base 点 (' + mxEff + ',' + myEff + ') 不变', Math.abs(basePt[0] - mxEff) < 1e-6 && Math.abs(basePt[1] - myEff) < 1e-6, JSON.stringify(basePt));

  // --- 3. 右键拖动 = 平移（不是绘制）---
  const popBefore = await ev(`state.board.pop`);
  await ev(`(() => {
    const x = ${cx - 100}, y = ${cy - 100};
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 2, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 80, clientY: y + 40, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: x + 80, clientY: y + 40, bubbles: true }));
    return true;
  })()`);
  const cam2 = await ev(`({ x: cam.x, y: cam.y, z: cam.zoom })`);
  ok('右键拖动后 cam 移动 (+80,+40)', Math.abs(cam2.x - (cam1.x + 80)) < 1 && Math.abs(cam2.y - (cam1.y + 40)) < 1, JSON.stringify(cam2));
  ok('右键拖动不绘制（pop 不变）', await ev(`state.board.pop`) === popBefore);

  // --- 3b. 左键拖动 = 划线（绘制，不平移）---
  const cam3 = await ev(`({ x: cam.x, y: cam.y })`);
  await ev(`(() => {
    makeClear();
    const x = ${cx - 120}, y = ${cy - 120};
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 40, clientY: y + 20, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 80, clientY: y + 40, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: x + 80, clientY: y + 40, bubbles: true }));
    return state.board.pop;
  })()`).then(pop => ok('左键拖动画出多个格子（pop > 1）', pop > 1, 'pop=' + pop));
  ok('左键拖动不平移（cam 不变）', Math.abs(cam3.x - (await ev(`cam.x`))) < 1e-9 && Math.abs(cam3.y - (await ev(`cam.y`))) < 1e-9);
  // 线连续性：起点/中点/终点所在格都应被画到（采样不留空隙）
  const lineOk = await ev(`(() => {
    const x = ${cx - 120}, y = ${cy - 120};
    const rect = canvas.getBoundingClientRect();
    const pts = [[0, 0], [40, 20], [80, 40]];
    return pts.every(([dx, dy]) => {
      const [c, r] = cellAtScreen(x - rect.left + dx, y - rect.top + dy);
      return c >= 0 && c < state.n && r >= 0 && r < state.n && state.board.cells[r * state.n + c] === 1;
    });
  })()`);
  ok('线连续：起点/中点/终点格均被画到', lineOk === true);

  // --- 4. 缩放+平移下单击落子：往返一致性 ---
  // 已知格 (30,30) → 屏幕坐标 → 点击 → 应画中 (30,30)（先确保 (30,30) 为空并重新取基线）
  const popMid = await ev(`(() => { paintCell(30, 30, 0); return state.board.pop; })()`);
  const scr = await ev(`(() => {
    const p = offsetToPixel(30, 30, s);
    return screenOf(ox + p.x, oy + p.y);
  })()`);
  await ev(`(() => {
    const x = ${rect.left + scr[0]}, y = ${rect.top + scr[1]};
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: x, clientY: y, bubbles: true }));
    return true;
  })()`);
  const hit = await ev(`state.board.cells[30 * state.n + 30]`);
  ok('缩放+平移下单击精确画中 (30,30)', hit === 1);
  ok('pop 增加 1', await ev(`state.board.pop`) === popMid + 1);

  // --- 5. 右键擦除（缩放态）---
  const scr2 = await ev(`(() => {
    const p = offsetToPixel(30, 30, s);
    return screenOf(ox + p.x, oy + p.y);
  })()`);
  await ev(`(() => {
    const x = ${rect.left + scr2[0]}, y = ${rect.top + scr2[1]};
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 2, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: x, clientY: y, bubbles: true }));
    return true;
  })()`);
  ok('缩放态右键擦除', await ev(`state.board.cells[30 * state.n + 30]`) === 0);

  // --- 6. 缩放+平移下拖放图案：落到指针格 ---
  const pbtn = await ev(`(() => { const b = [...document.querySelectorAll('.pat')].find(x => x.textContent.includes('2 格闪烁')); const r = b.getBoundingClientRect(); return { x: r.left + 10, y: r.top + 10 }; })()`);
  const targetCell = await ev(`(() => {
    const x = ${cx}, y = ${cy};
    return cellAtScreen(x - ${rect.left}, y - ${rect.top});
  })()`);
  await ev(`(() => {
    const b = [...document.querySelectorAll('.pat')].find(x => x.textContent.includes('2 格闪烁'));
    b.dispatchEvent(new PointerEvent('pointerdown', { clientX: ${pbtn.x}, clientY: ${pbtn.y}, button: 0, pointerId: 21, bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointermove', { clientX: ${cx}, clientY: ${cy}, pointerId: 21, bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointerup', { clientX: ${cx}, clientY: ${cy}, pointerId: 21, bubbles: true }));
    return state.board.pop;
  })()`);
  const placedAt = await ev(`(() => {
    const [tc, tr] = ${JSON.stringify(targetCell)};
    const [ac, ar] = computeAnchor(PATTERNS.find(p => p.name.includes('2 格闪烁')), tc, tr);
    for (const [c, r] of PATTERNS.find(p => p.name.includes('2 格闪烁')).cells) {
      const cc = ac + c, rr = ar + r;
      if (cc >= 0 && cc < state.n && rr >= 0 && rr < state.n && state.board.cells[rr * state.n + cc]) return true;
    }
    return false;
  })()`);
  ok('缩放态拖放落在指针格（' + targetCell.join(',') + '）', placedAt && await ev(`state.board.pop`) >= 2);

  // --- 7. 双击复位 ---
  await ev(`canvas.dispatchEvent(new MouseEvent('dblclick', { clientX: ${cx}, clientY: ${cy}, bubbles: true }));`);
  const camReset = await ev(`JSON.stringify(cam)`);
  ok('双击复位相机', camReset === '{"x":0,"y":0,"zoom":1}', camReset);
  ok('复位后显示 100%', await ev(`document.getElementById('stZoom').textContent`) === '100%');

  // --- 8. 缩放边界钳制 ---
  await ev(`(() => { for (let i = 0; i < 400; i++) canvas.dispatchEvent(new WheelEvent('wheel', { clientX: ${cx}, clientY: ${cy}, deltaY: -120, bubbles: true })); return cam.zoom; })()`).then(z => ok('放大钳制 ≤16', Math.abs(z - 16) < 1e-9, 'z=' + z));
  await ev(`(() => { for (let i = 0; i < 400; i++) canvas.dispatchEvent(new WheelEvent('wheel', { clientX: ${cx}, clientY: ${cy}, deltaY: 120, bubbles: true })); return cam.zoom; })()`).then(z => ok('缩小钳制 ≥0.5', Math.abs(z - 0.5) < 1e-9, 'z=' + z));

  // --- 9. 复位后原尺寸落子仍正确（回归）---
  await ev(`makeClear();`);
  const scr4 = await ev(`(() => { const p = offsetToPixel(60, 60, s); return screenOf(ox + p.x, oy + p.y); })()`);
  await ev(`(() => {
    const x = ${rect.left + scr4[0]}, y = ${rect.top + scr4[1]};
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: x, clientY: y, bubbles: true }));
    return true;
  })()`);
  ok('复位后单击画中 (60,60)', await ev(`state.board.cells[60 * state.n + 60]`) === 1);

  // --- 10. 大棋盘 240×240 完整落入视口（回归：s 下限钳制曾把大棋盘挤出去）---
  await ev(`(() => {
    const sl = document.getElementById('size');
    sl.value = 240;
    sl.dispatchEvent(new Event('change'));
    return state.n;
  })()`);
  ok('棋盘切到 240×240', await ev(`state.n`) === 240);
  const fit = await ev(`(() => {
    const corners = [[0, 0], [239, 0], [0, 239], [239, 239]];
    return corners.every(([c, r]) => {
      const p = offsetToPixel(c, r, s);
      const [sx, sy] = screenOf(ox + p.x, oy + p.y);
      return sx >= -2 && sx <= cssW + 2 && sy >= -2 && sy <= cssH + 2;
    });
  })()`);
  ok('240×240 四角格中心均在视口内（整板完整）', fit === true);
  await ev(`(() => {
    const sl = document.getElementById('size');
    sl.value = 120;
    sl.dispatchEvent(new Event('change'));
    return state.n;
  })()`);
  ok('恢复 120×120', await ev(`state.n`) === 120);

  console.log(`\n${pass} 通过, ${fail} 失败`);
  ws.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
