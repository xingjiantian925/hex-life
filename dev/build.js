#!/usr/bin/env node
/* 构建脚本：把引擎 dev/hexcore.js 内联进模板，生成单文件应用 index.html
 * 用法：node dev/build.js   （在仓库根目录或任意位置运行均可）
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const tmpl = fs.readFileSync(path.join(__dirname, 'hexlife_template.html'), 'utf8');
const core = fs.readFileSync(path.join(__dirname, 'hexcore.js'), 'utf8');
if (!tmpl.includes('/*@@HEXCORE@@*/')) {
  console.error('错误：模板缺少 /*@@HEXCORE@@*/ 占位符');
  process.exit(1);
}
const out = tmpl.replace('/*@@HEXCORE@@*/', core);
fs.writeFileSync(path.join(root, 'index.html'), out);
console.log('已生成 index.html（' + out.length + ' 字符）');
