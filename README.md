# Hex Life · 六边形康威生命游戏

> 把 Conway 生命游戏搬到**六边形格**（每格 6 邻居）上的浏览器实验。
> 单文件、零依赖、内置约 220 行引擎；图案库中的滑翔机与振荡器全部**经引擎逐步验证**。
> 规则体系源自 D. Bays (2005) *Life-like Automata on a Hexagonal Grid*。

![单文件·零依赖](https://img.shields.io/badge/单文件-零依赖-2dd4bf)
![图案库](https://img.shields.io/badge/图案库-14%20个（引擎验证）-ffd166)
![测试](https://img.shields.io/badge/测试-105%20项断言-5fb3a7)
![棋盘](https://img.shields.io/badge/棋盘-最大%20240%C3%97240-94a3b8)
![FPS](https://img.shields.io/badge/性能-60%20FPS%20%C2%B7%20240%C3%97240-4a9)

| 经典图案（滑翔机 ×4 + 振荡器） | 引擎实验室 · 邻居数热图 |
| --- | --- |
| ![patterns](docs/patterns.png) | ![heat view](docs/heat-view.png) |

## 快速开始

**双击打开 [`index.html`](index.html) 即可**——不需要服务器、不需要构建、不需要联网。
推荐用 Chrome / Edge / Firefox 桌面版（1440×900 窗口体验最佳）。

```
# 从源码重新构建（可选；index.html 已提交，直接打开就能玩）
node dev/build.js
```

## 操作

| 操作 | 功能 |
| --- | --- |
| 左键单击 | 画一个活格 |
| **左键拖动** | **画线**（沿轨迹每 2px 采样，快速拖动不留空隙） |
| Shift + 左键拖动 | 画擦除线 |
| 右键单击 / Shift + 单击 | 擦除一个格 |
| **右键按住拖动** | 平移视图 |
| 滚轮 | 缩放 0.5×–16×（以指针为锚点） |
| 双击画布 | 复位视图 |
| 拖「经典图案」到棋盘 | 放到指针位置；直接点图案放中心 |
| `空格` / `N` / `R` / `C` | 播放暂停 / 单步 / 随机生成 / 清空 |

默认 **循环环绕（环面）** 边界：细胞从上边出去会从下边回来（滑翔机因此可以永远飞）；可切到死亡边界。

## 规则（B 诞生 / S 存活）

六边形格上每个细胞恰好有 **6 个邻居**（方形格是 8 个），所以活邻居数只可能是 0–6：

- **B（Birth）**：死细胞的邻居活格数**恰好等于**该数字时 → 复活
- **S（Survival）**：活细胞的邻居活格数**恰好等于**该数字时 → 继续存活

例如 **B3/S245** = 死细胞 3 邻出生，活细胞 2/4/5 邻存活。

内置四条预设（点卡片左上角 **`?`** 可查看每条规则的详细说明气泡）：

| 规则 | 含义 | 特点 |
| --- | --- | --- |
| **B2/S35**（默认） | 2 邻出生，3/5 邻存活 | Bays 2005 第一条规则；已知行为最丰富：周期 5 滑翔机 + 多种振荡器 |
| **B2/S34** | 2 邻出生，3/4 邻存活 | 开源项目 HexCell 的默认规则；含已验证的周期 48 超长振荡器 |
| **B3/S23** | 3 邻出生，2/3 邻存活 | 方形格经典规则原样移植；**注意**方形格滑翔机在六边形格不存在（10 种摆法均 5 代内灭绝） |
| **B3/S245** | 3 邻出生，2/4/5 邻存活 | Bays 第二规则，行为偏安静；15 万候选搜索未发现滑翔机 |
| **B1/S2**（雪花） | 1 邻出生，2 邻存活 | 出生门槛极低；单种子持续向外分枝，形成雪花/珊瑚状轮廓 |
| **B1/S23**（小分型） | 1 邻出生，2/3 邻存活 | 更易爆发；随机棋盘迅速铺满，局部出现小尺度自相似团簇 |
| **B1/S56**（烟花） | 1 邻出生，5/6 邻存活 | 存活苛刻，一边熄灭一边爆新格；单种子呈 36↔384 格周期脉动 |

也可以输入任意 `B…/S…` 自定义规则。

## 引擎实验室

引擎不只是后台的黑箱，它被做成了可看、可玩的东西：

- **邻居数视图**（控制区「视图」切换）——把引擎每代实际读取的数字直接画成颜色（0–6 各一色）；悬停任意格子会高亮它 + 引擎为它数的 6 个邻居，并在状态栏读出判定过程，例如 `死格，2 个活邻居 → 下一代出生（B2 命中）`。
- **7 位规则掩码编辑器**（规则区）——规则在引擎里就是两个 7 位二进制数（B3/S245 → B=`0001000`、S=`0101010`）；编辑器把这 14 位画成方格，点按即改规则，与输入框/卡片双向同步。
- **引擎原理面板**——页脚「内置引擎」链接打开，讲清坐标系（offset→cube）、掩码演化、双缓冲边界与渲染管线。

![规则说明气泡](docs/rule-popover.png)
![引擎原理面板](docs/engine-panel.png)

## 经典图案库（14 个，全部经引擎验证）

| 图案 | 类型 | 周期 | 规则 | 格数 |
| --- | --- | --- | --- | --- |
| 滑翔机 · 上 / 右上 / 右 / 下 | 滑翔机（每周期平移 1 格） | 5 | B2/S35 | 10 |
| 6 格环振荡器 | 振荡器 | 3 | B2/S35 | 6 |
| 12 格振荡器 | 振荡器 | 3 | B2/S35 | 12 |
| 11 格振荡器 | 振荡器（大型） | 4 | B2/S35 | 11 |
| 2 格闪烁 | 振荡器（最小） | 2 | B2/S35 | 2 |
| 7 格闪烁 | 振荡器 | 2 | B2/S35 | 7 |
| 风车 | 振荡器 | 4 | B2/S35 | 4 |
| 长周期振荡器 | 振荡器 | 12 | B2/S35 | 5 |
| 超长周期振荡器 | 振荡器（放置时自动切规则） | 48 | B2/S34 | 8 |
| 静物 · 小船 | 静物（放置时自动切规则） | 1 | B3/S245 | 6 |
| 振荡器 · B3/S245 | 振荡器（放置时自动切规则） | 4 | B3/S245 | 7 |

验证标准：放到 32×32 环面中央逐代演化，计算**平移不变形状签名**；第 p 代签名重现且位移为 0 → 周期 p 振荡器；位移非零且 2p 代位移恰好翻倍 → 周期 p 滑翔机。

## 内置引擎（~220 行，零依赖）

不联网、不加载库、没有后端，所有演化都在浏览器本地完成。核心四件事：

1. **坐标**：尖顶 odd-r 偏移坐标 → 立方坐标 (x,y,z)。偏移坐标里"平移一行"会错位半格，立方坐标里 6 个邻居才是 6 个固定方向单位步——邻居计数与滑翔机位移验证都靠它。
2. **规则 = 两个 7 位掩码**：每代数出邻居数 k，读 B/S 掩码第 k 位决定生死。
3. **演化**：`cells/ages` 与 `next/nextAges` 双缓冲交换，绝不读半新不旧的状态；环面边界用索引取模。
4. **渲染**：网格只画一次到离屏画布，每帧按相机整块 blit；活格按年龄分 5 个色桶、每桶一次 Path2D 填充；**视口裁剪**（只画屏幕内的格子）+ **小格点画**（屏幕半径 < 2.5px 时改画方点，放大自动切回清晰六边形），240×240 大盘稳定 60 FPS；邻居数热图同理，只在棋盘变化时重算。

图案来源与搜索统计：对 3 条规则系统枚举了约 15 万个 4–13 格候选形状，共验证通过 **920 个图案**（B2/S34 463 个振荡器、B2/S35 434 个振荡器 + 1 个滑翔机、B3/S245 22 个），本页精选 14 个入库。
**诚实声明**：B3/S245 论文（图 2）声称的周期 7 滑翔机无法复现——图中 8 个状态簇全部在 7 代内灭绝，过不了上述验证，故未收录。

## 项目结构

```
hex-life/
├── index.html               # 单文件应用（引擎已内联），双击即玩
├── README.md
├── .gitignore
├── docs/                    # README 引用的截图
│   ├── patterns.png         #   经典图案视图
│   ├── heat-view.png        #   邻居数热图（引擎实验室）
│   ├── engine-panel.png     #   引擎原理面板
│   ├── line-drawing.png     #   左键拖动画线
│   ├── rule-popover.png     #   规则说明气泡
│   ├── zoom-pan.png         #   滚轮缩放 + 右键平移
│   ├── big-board.png        #   240×240 大盘（完整落入视口）
│   └── glider-trace.png     #   滑翔机飞行轨迹（测试生成）
└── dev/                     # 源码与测试（index.html 由它们构建）
    ├── build.js             # 构建脚本：模板 + 引擎 → index.html
    ├── hexcore.js           # 引擎核心（坐标/邻居表/掩码演化/环面）
    ├── hexlife_template.html# 页面模板（/*@@HEXCORE@@*/ 处内联引擎）
    └── tests/
        ├── smoke.js         # 引擎单元断言（19 项，纯 Node）
        ├── cdp_test.js      # 浏览器端到端：规则/播放/图案/键盘（26 项）
        ├── cdp_drag.js      # 图案拖放（7 项）
        ├── cdp_zoom.js      # 缩放/平移/画线/大棋盘适配（22 项）
        ├── cdp_rulepop.js   # 规则说明气泡（13 项）
        └── cdp_engine.js    # 引擎实验室（18 项）
```

## 开发与测试

共 **105 项断言**（19 单元 + 86 浏览器端到端）。端到端测试通过 Chrome DevTools Protocol 驱动 headless Chrome：

```bash
node dev/build.js            # 重新生成 index.html

# 启动 headless Chrome（1440×900，端口 9222）
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --disable-gpu --no-sandbox --remote-debugging-port=9222 \
  --window-size=1440,900 "file://$PWD/index.html" &

node dev/tests/smoke.js      # 引擎单元（无需浏览器）
node dev/tests/cdp_test.js
node dev/tests/cdp_drag.js
node dev/tests/cdp_zoom.js
node dev/tests/cdp_rulepop.js
node dev/tests/cdp_engine.js
```

约定：修改 `hexcore.js` 后必须先过 `smoke.js`；修改模板后先 `build.js` 再过全部 CDP 套件；新增图案必须先过引擎级验证（见上文验证标准）。

## 参考

- D. Bays, *Life-like Automata on a Hexagonal Grid*, Complex Systems 15(3):245–262, 2005（[PDF](https://content.wolfram.com/sites/13/2023-02-15-3-4.pdf) · [DOI](https://doi.org/10.25088/ComplexSystems.15.3.245)）
- [CEUR Vol-2650 六边形格自动机研究](https://ceur-ws.org/Vol-2650/paper16.pdf)
- [NUS SMS Medley：Conway's Game of Life](http://sms.math.nus.edu.sg/smsmedley/Vol-40-2/Conway's%20Game%20of%20Life.pdf)
- [ConwayLife Wiki：Hexagonal neighbourhood](https://conwaylife.com/wiki/Hexagonal_neighbourhood)
- 开源实现参考：[matejker/game-of-life](https://github.com/matejker/game-of-life) · [PEDx/HexCell](https://github.com/PEDx/HexCell) · [ayberkydn/hexagonal-game-of-life](https://github.com/ayberkydn/hexagonal-game-of-life) · [arunarjunakani/HexagonalGameOfLife](https://github.com/arunarjunakani/HexagonalGameOfLife)

---

本项目代码仅供学习与研究使用。
