# 更新日志

本仓库自 **2.0.0** 起是 [dsh-theme-endfield](https://github.com/ymh0000123/dsh-theme-endfield) 的精简分支，基线为上游 `v1.2.10`。

## 2.0.1

### 变更

- **余额胶囊改为三格并列**：`余额 ¥72.37 │ 今日 88.9M │ 谷时 7:40 转峰`。每格同为「小字标签 + 大字读数」，格与格之间一根 1px 竖线；今日用量从原来的 9px 附注升到 14px 主体字，不再是余额的脚注。
- **峰谷状态补上倒计时**：一格内包含当前状态（峰时 / 谷时）、距下次切换的剩余时间、切换去向（转峰 / 转谷），每秒刷新。倒计时解析计算（不逐分钟扫描），切换时刻缓存后只在跨过时重算；格式按余量分三档（`N天N时` / `时:分` / `分:秒`），读数格定宽，胶囊宽度不随秒针抖动。
- `docs/engineering-notes.md` 峰谷章节、`docs/features.md` 与设置项提示文案同步。

## 2.0.0

### 移除

- **动画组**：滚动动效、启动动画（loader）、以及它们共用的动画调度代码。设置项 `03 动画` 整组删除。
- **娱乐组**：雷电彩蛋、署名卡、余额定价表。设置项 `04 娱乐` 整组删除，宿主侧 `30-balance-bridge` 的定价路由一并删除。
- **音频组**：注意力提示音、上传音效、提示音文件与 `sounds/`、`lib/audio.js`、`lib/slots.js`、`scripts/build-sounds.js`。设置项 `05 音频` 整组删除。
- **Sarkaz 字体管线**：`src/styles/sarkaz-font.css`、`assets/fonts/`、`assets/sarkaz-alphabet.png`、`scripts/build-font.js`。水印改用系统字体栈。
- **工作区会话行覆盖**：不再改写行高亮几何，交回应用原生高亮（行自带 3px 描边框 + `background-clip: padding-box`），主题只通过 `--dsw-specific-sidebar-nav-item-active/-hover` 染色。
- **「完全权限」确认框重绘**：恢复应用自带 Modal 外观，去掉全屏白条、胶囊按钮与擦入入场动效。
- 对应的 11 个设置字段、4 个设置分组、15 个测试文件与相关文档章节。

### 新增

- **设置 `03 信息显示 › 余额胶囊`**：一行三项读数——钱包余额（宿主读 API key 打官方余额接口，失败回退 DSH account）、今日用量（宿主按本地时区汇总各会话 `assistant/message.usage`）、当前峰 / 谷状态标（client 本地推算：工作日 09:00–12:00、14:00–18:00 高峰，其余含周末与法定节假日为低谷）。胶囊位置、防遮挡规则沿用原实现，默认关闭。

### 变更

- `package.json` 版本 `2.0.0`，仓库地址改为本 fork。
- Client 产物 705 KB → 431 KB（17 个片段），Host 产物 72 KB → 55 KB（9 个片段）。
- 文档同步删减：`docs/features.md` 去掉动画 / 娱乐 / 音频 / 弹窗重绘章节，`docs/testing.md` 去掉入场动效测试章节，`docs/engineering-notes.md` 的会话行高亮分析加注「v2.0.0 已撤回覆盖」并转为历史记录。
