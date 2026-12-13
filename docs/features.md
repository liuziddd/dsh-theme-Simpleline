# 设置项与功能

设置项的行为、默认值、字段名与边界情况。设计取值见 [design-language.md](design-language.md)，实现细节见 [engineering-notes.md](engineering-notes.md)。

设置入口：**设置 › 终末地主题设置**。全部文案跟随 DSH 的语言设置（中/英）即时切换，无需刷新。

## 持久化方式（不再用 localStorage）

历史内存风格：这些开关最初存浏览器 `localStorage`。由于浏览器存储按「协议 + 主机 + 端口」的 origin 隔离，而 DSH Desktop 每次启动都在 127.0.0.1 绑定一个**随机临时端口**，端口一变 origin 就变，上次保存的设置永远读不到，表现为「重启后恢复默认」。已改用 DSH 官方的用户设置命名空间：

- **DSH 0.2.0-rc.2 / 0.1.7-rc.1 及以后（当前）**：**Host 端（index.js）** 导出 schemastery `Config`，13 个字段全部 `.volatile()`——这两代都只把 volatile 字段投影成可编辑表单；命名空间就是本插件在 `cordis.patch.yml` 里那一行的 profile entry id（`theme-endfield`）。**浏览器端（client.js）** 用 `ctx.configForms.get('theme-endfield')` 读/写/订阅，值由 DSH 的设置服务写进 profile patch `<profile>/cordis.patch.yml`。另外 Host 会调用 `ctx.settings.configure({ auto: false }, ctx.fiber)` 告诉 DSH 本插件自带设置页，不要再自动生成一份。0.2 的这套接缝与 0.1.7 完全相同，本插件侧不需要改动；0.2 真正改掉的是三个**应用侧**细节（回合状态标签的类名与着色机制、右侧栏列名、插件卡片文案来源），见 [engineering-notes.md § DSH 0.2.0-rc.2](engineering-notes.md#dsh-020-rc2-上失效的三处应用侧钩子v116-已跟进)。
- **≤ 0.1.5-rc.2（旧宿主，仍兼容）**：Host 通过 `ctx.settings.register('dsh-theme-endfield', schema)` 声明命名空间，由 `@deepseek-ai/dsh-settings-file` 落到 `<dshHome>/settings.yaml`；浏览器端用 `ctx.settingsScope` 的 `bind({ namespace, decode })` 读写。client 在找不到 `configForms` 时自动回落到这条路径。

两代的落盘位置都由 DSH 决定（`$DSH_HOME` 或 `~/.dsh/...`），与浏览器 origin/端口无关，因此在 **dsh web（浏览器、固定/默认端口）** 和 **DSH Desktop（随机临时端口）** 两种运行方式下设置都能正确持久化——它们跑的都是 127.0.0.1 loopback 页面，DSH 会把连接解析为 `host` 持久化模式。

> **升级提示**：0.1.7-rc.1 废弃了 `settings.yaml`（启动时改名为 `settings.yaml.imported`），且其内置迁移只认少数几个段落名，旧的 `dsh-theme-endfield` 段落不在其中——**升级后请在「设置 › 终末地主题设置」里重设一次**。旧值仍可在 `settings.yaml.imported` 中手工对照。详见 [engineering-notes.md § DSH 0.1.7-rc.1 换掉了整套 settings API](engineering-notes.md#dsh-017-rc1-换掉了整套-settings-api-v110-已跟进)。

下表「字段」（缩写）就是存储里的字段名：0.1.7-rc.1 起是 profile patch 里 Config 的 volatile 路径，旧世代是 `settings.yaml` 段落里的键，两者同名（都等价于旧 localStorage 键名的尾部）。

> **字段名是 camelCase，且必须与 Host schema 逐字一致**（复合字段尤其：`contourAnim` 而非 `contour-anim`）。字段名对不上时，值会**静默**落在没人读的地方（旧世代是 `settings.yaml` 里多一行未声明键；0.1.7 起是对非 volatile/未声明路径的写入被 schema 拒绝），声明字段仍是默认——表现为「开关刷新后复位」。成因、影响面与旧存档的迁移见 [engineering-notes.md § 存储字段名](engineering-notes.md#存储字段名必须来自-schema不能用去掉前缀推出来issue-15)，回归测试见 [testing.md](testing.md#设置页)。

## 总览

| 组 | 开关 | 默认 | 命名空间字段 |
| --- | --- | --- | --- |
| 01 主题 | 终末地主题 | 开 | `enabled`（旧键 `dsh-theme-endfield-enabled`）|
| | 主题配色 | 谷地黄 | `palette` |
| | 主题圆角 | 直角 | `radius` |
| | 磨砂玻璃 | 关 | `glass` |
| 02 背景 | 等高线背景 | 关 | `contour` |
| | 动态等高线 | 开 | `contourAnim` |
| | 鼠标轨迹 | 关 | `contourTrail` |
| | 等高线绘制 | Canvas | `contourRenderer` |
| | 动态帧率 | 24 FPS | `contourFps` |
| | 动态速度 | 标准 | `contourSpeed` |
| | 滚动暂停 | 开 | `contourScrollPause` |
| | 背景水印 | 开 | `watermark` |
| | 水印保持显示 | 关 | `watermarkPersist` |
| 03 信息显示 | 余额胶囊 | 关 | `balanceCapsule` |

取值约定（与 localStorage 时代的极性完全一致，现在由 schema 默认值保证）：**默认开启**的开关在该 schema 里默认存 `'1'`，客户端读作 `!== '0'`；**默认关闭**的存 `'0'`，读作 `=== '1'`。回滚/清除字段时客户端回到 schema 默认值；异常存储值被 schema 校验拒绝，不会悄悄改变出厂观感。

---

## 01 主题

### 终末地主题（总开关）

关闭后移除令牌层与样式表，界面回到应用原生外观，无需刷新。它同时是**所有其他功能的总闸**：关闭会一并拆掉水印与等高线。

**关闭后设置页仍保持可读。** 这一点需要专门处理：开关按钮的强调色底来自主题自己的样式表，样式表随主题关闭而移除，所以关闭时按钮回退到应用原生令牌（选中态实心底、常态透明描边），而不是留下「黑字落在深色面板上」的不可读状态。

### 主题配色

用一个下拉菜单在**谷地黄**（默认，`#fff500`）、**武陵青**（`#14d0d0`）、**重燃赤**（`#ff3b2e`，危机合约 KV 取色）、**浸蓝**（`#7d6fff`，浸蓝测试作战 KV 的蓝提亮到能当芯片）与**基石蓝**（`#4b93ff`，The Foundation 圣所 KV 的高光蓝）之间切换：选项一次列全，选中项就是当前配色，跨套直选一次到位。设置行带一个色块预览，而不只是写颜色名。

第四套配色落地时这个控件从「点按循环」改成了下拉：循环按钮在三色之后要求用户记住环的顺序，且只能一格一格挪；下拉把所有配色同时摆在眼前，选谁得谁，代码里也不再需要「下一套」的推演。第五套只是多了一行 `<option>`。

五套配色分成两种行为：谷地黄与武陵青的**悬停是压深**；重燃赤与浸蓝的**悬停是提亮**（`#ff5f4d` / `#8e82ff`）——这两支色相在各自的主色以下都没有 AA 余量，再深一档墨字只剩 3.99:1，所以它们"点燃"而不是"压深"。基石蓝落在边界上：下压档还有 4.95:1，但只剩 0.45 余量，于是也跟着提亮（`#7ab2ff`，8.69:1）。理由见 [design-language](design-language.md#红与蓝为什么悬停要变亮)。

浸蓝还有一条独有的规则：**亮色模式回到原画蓝**（`#2831CC`），而不是发明第二支蓝。理由见 [design-language](design-language.md#浸蓝为什么不是-kv-里那个蓝)。

### 背景大字跟随配色

背景水印默认写 `ENDFIELD`；选中**基石蓝**时改为 `THE FOUNDATION`，字号同步从 `9.5vw` 缩到 `5.3vw`，让两行字在画布上占同样的宽度（实测 655px 对 650px），不会在边缘被切掉。字与字号都是 CSS 变量（`--edge-wordmark` / `--edge-wordmark-size`），字体仍然由 `::before` 生成，页面翻译器没有可改写的文本节点。范围刻意只管背景水印。

切换只是 `<body>` 上加减一个 class，不重新注册令牌层、无 JS 重绘。唯一的例外是等高线画布（canvas 描边不能是 CSS 变量），由 `MutationObserver` 监听 class 变化触发重绘——顺带让「别的标签页改了配色」也能跟着变。

### 主题圆角

直角（默认）/ 圆角。同样是一个 class：`body.theme-endfield-round` 让整组 `border-radius: 0` 规则失效，恢复应用原生圆角。

---

## 02 背景

### 等高线背景（默认关闭）

参考等高线地形图：整屏铺满强调色细线，闭合环线相互嵌套成大小不一的「岛屿」。

线不是贴图也不是手绘路径，而是**标量场的真等值线**——因为动画的连贯性来自场本身：场变形后重新提取，环线会像真实地形一样合并、分裂，平移一张贴图做不到这件事。

- **场** = 若干正负相间的高斯凸起之和（既有山峰也有洼地）+ 三道极缓的长波正弦
- **线** = marching squares 在 21 个等间距高度上取等值线
- **连线** = 线段按边 ID 缝合成连续折线，再以二次曲线绘制

**密度随视口自适应**：上面的 21 级 / 22 岛是按桌面窗口调的，按「每面积」施加在窄窗口就会读作一堆乱线。短边低于 640px 时，层级数与岛屿数都向 10 随宽度线性递减（320px 触底），线距随之拉开；**短边 ≥640px 逐字节回到出厂密度**，桌面输出不变。覆盖率验证器（accept-or-reroll）按「该视口实际将画的层级数」评分，小窗的无空白区保证不变。见 `contourLevelsFor` / `contourBumpsFor`。
算法细节与实测数据见 [engineering-notes.md § 等高线](engineering-notes.md#等高线背景).

**图层挂在应用外框内部**，`inset:0; z-index:0`，落在「外框底色之上、所有定位子元素之下」。正文永远在图层之上，前景对比度不受影响。挂载期间会把外框、对话列、右侧栏列（0.1.x 叫详情列）与侧栏的不透明底色置为透明（`:has()` 守卫使功能关闭时全部规则失效）。

**关闭时零逐帧开销**——不是在 rAF 里空转再提前返回，而是整个循环停掉。

### 动态等高线（默认开启，需先开启等高线背景）

等高线流动变形。动态帧率提供 `24 FPS`、`60 FPS`、`120 FPS` 三档，默认 `24 FPS`；动态速度提供 `1x`、`2x`、`4x` 三档，分别对应慢速、标准、快速，默认 `2x`。两者写入 schema 字段 `contourFps` / `contourSpeed`（UI/存储键分别是 `dsh-theme-endfield-contour-fps` / `dsh-theme-endfield-contour-speed`，由 `PREFS_KEY_TO_FIELD` 映射；旧世代落盘时用的是 UI 键的尾部拼写），非法值自动回退到默认值。关闭则为静态图案，不做任何逐帧计算。

**尊重系统「减少动态效果」**：`prefers-reduced-motion` 下图案照常渲染（静态纹理不算动效），但场变形不启动——即使开关是开的。此时设置行会说明是系统偏好在生效，而不是让开关看起来失灵。

### 背景水印（默认开启）

`ENDFIELD` 大字水印（选中基石蓝时改为 `THE FOUNDATION`，见[背景大字跟随配色](#背景大字跟随配色)），默认只在**新建会话页**（hero）显示，居中跟随标题。

- `pointer-events: none`，不拦截点击与文本选择；
- 强度按配色分别声明为 CSS 变量 `--edge-wm-alpha`（亮 `0.13` / 暗 `0.085`），配色切换时自动重解析；
- 深色模式取更低的 alpha：在近黑底上**叠加**亮度，比在纸底上**减去**亮度显得响得多。

**防浏览器误翻译**：字形由 CSS `content`（`::before`）绘制，元素本身没有任何 DOM 文本节点，逐文本节点遍历的翻译器看不到它；另加 `translate="no"`、`class="notranslate"`、`lang="en"`、`aria-hidden="true"`。

### 水印保持显示（默认关闭，需先开启背景水印）

开启后，对话页等非新建会话页面也显示水印。

此时水印挂载在**会话列内部**，以 `z-index: -1` 位于正文**之下**（该列在水印挂载期间获得 `isolation: isolate` 与 `position: relative`，卸载后自动还原）。之所以不挂 `<body>`：一个 fixed 的 body 子节点会画在消息文字**之上**，把用户正在读的内容洗白。

---

---

## 03 信息显示

### 余额胶囊（默认关闭）

打开后页面顶部出现一行药丸形胶囊，五格读数**并列同权、用 1px 竖线分隔**：`余额 ¥72.37 │ 今日 88.9M ¥1.23 │ 本月 ¥8.90 │ 可撑 61天 │ 谷时 7:40 转峰`。每格都是「小字标签 + 大字读数」的同一套写法，今日用量不再挂在余额后面当脚注，费用也不会另起一行。

- **余额**经宿主路由 `/theme-endfield/balance` 取回：宿主先读本机配置里的 API key 打官方余额接口，拿不到再退回 DSH 的 account 登录服务。两条路都在本机进程内完成，页面不直接连外网。
- **今日用量**经 `/theme-endfield/usage`：宿主把**本地时区当天**各会话 `assistant/message.usage` 的 `totalTokens` 相加。活跃会话在内存里直接读（`ctx.sessions.list()` + `snapshotEvents()`），已落盘的会话用 `sessionQuery.readSession()` 解码，并且每个本地日只读一次、缓存到日切；候选集先按 `header.createdAt` 收窄到当天，不会为显示一行数字去扫全库。
- **费用与可撑天数**来自本机的 `dsh-cost-meter` 插件：宿主用 `ctx.get('costMeter')` 取它的服务，调 `getBillingStatistics({ basis: 'total', displayCurrency: 'CNY' })` 并行读「今日 / 本月 / 近 7 天」三段，只拿聚合后的 `totals.cost`，主题自己**不复制任何价格表**。`可撑 = 余额 ÷ (近 7 天费用 ÷ 7)`，四舍五入到「天」（不足 10 天保留一位小数）。没装 `dsh-cost-meter` 时这三处显示 `—`，不会用 token 数硬折算成钱。
- **峰 / 谷**完全在 client 本地推算，宿主不提供排班表：工作日 09:00–12:00、14:00–18:00 为高峰，其余（含周末与法定节假日）为低谷，节假日表由主题自己保管（见 [engineering-notes.md § 峰谷时段判定](engineering-notes.md#峰谷时段判定余额胶囊的状态标)）。这一格同时给出**当前状态**（峰时 / 谷时）、**距下次切换的剩余时间**（`7:40`）与**切换去向**（转峰 / 转谷），按秒刷新；高峰时段整格用主题强调色点亮。
- **刷新**：余额与用量挂载时取一次，之后每 60 秒静默重取一次；取失败保留上一次的值，不弹任何提示。倒计时由 client 自己算，不依赖接口，所以两次轮询之间也在走。
- **位置与防遮挡**：位置取 `balanceCapsulePosition`（居中 / 左侧 / 右侧），侧栏展开或鼠标停在胶囊附近时自动让位（`balanceCapsuleSidebarHide` / `balanceCapsuleHoverHide`），这套定位逻辑沿用原实现，没有改动。

## 其他自动生效的修正

不需要开关、随主题一起生效的可读性修正：

| 位置 | 问题 | 结果 |
| --- | --- | --- |
| 设置 › 模型 行操作（`编辑`） | 白字压在强调底上，1.05:1 | 16.50:1 |
| Cordis / 技能 / 工具 检查面板按钮 | 同上 | 16.50:1 |
| 附件轮播箭头 | 同上 | 16.50:1 |
| 亮色模式「移除」按钮 | `#ff3b30` 红字在面板底上 3.16:1 | 5.16:1 |
| 回合状态标签「Deep diving…」 | 渐变文字仍是品牌蓝 | 两配色四个色标全部达 AA（0.2 起标签改用遮罩扫光，换色走 `--dsw-alias-label-deep-diving*` 两个令牌，结论不变） |
| 提问卡片「推荐」徽标 | 前景与背景令牌被映射成同一值，完全不可见 | 16.50:1 |
| 提问卡片选项编号 | 暗色选中行上黑底黑字，1.25:1 | 11.69:1 |
| 新建会话页背景光晕 | 写死的 `#6187D8` | 改强调色，按亮度对齐原强度（`*_heroGlow` 模块自 0.1.2-rc.1 起已不存在、0.2 仍无，规则保留为自愈钩子） |
| 会话头部预设徽章（agent preset，如「创造模式」） | 上游把徽章移进 `_headerActions` 插槽的包裹层里，主题的 `>` 选择器失配，退回默认灰胶囊 | 恢复强调色填充 + 黑字，**尺寸沿用上游**（不撑宽） |
| 审批弹窗（「等待审批」） | 上游是塞在输入区里的一张圆角描边小卡 | 重绘为**贯穿屏幕左右白条 + 上下遮罩**的居中确认框，按钮改为胶囊（拒绝=深色+✕，允许一次=信号黄+◎），见下 |
| 审批白条 containing block 兜底 | #41 只释放了输入区座位的 `will-change`；实测 0.2.2-rc.1 里座位祖先链没有别的元凶，但「自动授权审查」的用户报告证明这类塌陷会真实发生 | 面板挂载期间对座位**及其已核实的结构层**（`[data-conversation-scroll]`、`[data-conversation-content]`、`_centerCol`、`_frame`）一并释放全部产生 containing block 的属性（transform / filter / backdrop-filter / perspective / container-type / content-visibility / contain）；附带修复：带主体（图标+名称）的审批卡类名是 `<hash>_card <hash>_withSubject`，卡片钩子从 `$=` 放宽为 `*=` 才能命中 |

### 审批弹窗：全屏白条 + 上下遮罩

工具越权执行时弹出的 `[data-approval-key]` 面板被重绘成参考图那种形态：**不透明纸色横条从屏幕左缘贯到右缘、垂直居中，页面其余部分只有上下被压暗**——实现上没有加任何 DOM：面板自己的 root 变成 fixed 全屏 flex 层，它的半透明黑底就是遮罩，中间的白条不透明地盖住横带，遮罩自然只剩上下两截。文字居中，「等待审批」保留状态点但去掉警示底色。两个按钮改成终末地胶囊（左取消深灰配白 ✕、右确认信号黄配 ◎，墨字对比度与主题其它实心芯片同一条 AA 约束）。**圆角模式同样保持胶囊**，且所有选择器都钉在语义锚点上（`data-approval-key` + `[class*='_card']` 等 CSS-module 后缀），上游重哈希不会失效——`test/selector-guard.test.js` 钉住这三个钩子。
**挂载期间的 containing block 兜底（#41 的延伸）**：白条是 `position: fixed`，座位到视口之间的**任何**产生 containing block 的祖先都会把白条重新压扁成一条线（#41 的实测就是输入区座位的 `will-change: transform`）。面板在屏时应用本来就处于模态阻塞，主题因此同时释放座位与已核实结构层上的全部致产属性；`test/approval-band-transform.test.js` 用「座位自身干净、祖先带 container-type / transform」的两个白条夹住这条规则——对照组塌陷、这两条满屏，才证明释放真的生效。


这些的成因分析见 [engineering-notes.md § 已修问题归档](engineering-notes.md#已修问题归档)。
