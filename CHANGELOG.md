# Changelog

所有重要变更都会记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

Verto fork 自 [pot-app/pot-desktop](https://github.com/pot-app/pot-desktop)。分叉点为上游 `594d32e`，在那之前的变更记录见[上游仓库](https://github.com/pot-app/pot-desktop/blob/master/CHANGELOG)。

---

## [4.0.1] — 2026-08-28

4.0.0 发布后的首个补丁版：集中在窗口复用与虚拟桌面 / 全屏 Space 上的行为修正、Windows 编译修复与透明效果调整，另带来几个小功能。

### 新增（Added）

- **透明效果改用系统毛玻璃**。macOS 用 NSVisualEffectView、Windows 11 用 Mica、Windows 10 退到 Acrylic，并放开 macOS；毛玻璃底色统一按 **95% 不透明度**。
- **文字识别设置新增「窗口默认置顶」**，识别窗沿用翻译窗的同一开关。
- **永久保留模式下启动即预热翻译窗口**，设置项改名「关窗行为」。
- **三端补齐复用窗口的桌面行为**：macOS 划词弹窗也能出现在全屏应用的 Space 上；Windows 把复用的窗口搬到当前虚拟桌面；三端统一给瞬态弹窗提层。
- **Linux 划词取词补第二级兜底**，二次启动改为把窗口叫回前台。
- **macOS 安装窗口（dmg）布局与背景重做**。

### 修复（Fixed）

- **Windows 编译失败**：`IVirtualDesktopManager`（windows 0.58）与 tao 的 `HWND`（windows 0.61）版本不匹配，搬虚拟桌面相关代码无法编译，已按原始指针重新包装对齐。
- **预热的翻译窗口会自己弹出来**，根因是前端「启动即显示」那条通路；预热窗不再永久丢掉初始文本兜底。
- **备份恢复后 reload store 并自动重启**，不再需要手动重启。
- **config.json 被外部改写时**，把变化广播给已打开的窗口。
- **失焦关窗**改成窗口作用域监听，并让开关双向生效。
- **截图遮罩还在屏幕上时重新取图**不再抓到旧画面；修复截图窗口复用后的取图丢失、多屏错屏与陈旧截图。
- **OCR** 补上漏掉的 `pt_pt` 语言键，Windows 分支不再 panic。
- **配置事件名转义**掉 Tauri 不接受的全部字符。
- **窗口主题跟随应用主题**，修浅色下侧栏发灰。
- **图钉**不再与「瞬态弹窗提层」抢同一个置顶属性，并在窗口谢幕时复位。
- 本地恢复备份的提示改到选完文件之后再弹。
- **macOS 复用的弹窗被钉在旧桌面**，切 Space 后翻译窗口出现在另一个桌面。
- **Linux 失焦自动关闭在 Wayland 上永不触发**，并修正 Wayland 文档里的窗口规则。
- 补 `fs:allow-read-text-file` 权限，插件系统在三端恢复可用。
- **签名拉取失败时终止发布**，不再产出空签名清单。
- 清掉 src-tauri 的 12 条 clippy 告警。

### 变更（Changed）

- 图钉统一成一次性覆盖，默认关闭且不受配置影响。
- cargo fmt 一次性拉平 src-tauri。

### 工程基建（不影响终端用户）

- CI lint 门禁固定工具链 1.98.0，并真正卡住格式与 clippy 回归。
- Linux 构建改为同架构原生，修 Linux 包依赖名与 arm64 更新通道。

---

## [4.0.0] — 2026-08-23

本条目覆盖 `refactor/modernization` 分支相对上游 master 的全部 **63 个提交**（282 个文件，+11521 / −11625）。

跨过一整个大版本号（上游最后一版是 3.0.7）是因为这次带**破坏性变更**：应用更名、
bundle identifier 与配置目录变更、Tauri v1 → v2 全量迁移，老用户的配置不会被自动继承。

### 亮点

- **划词翻译冷启动从约 5 秒降到亚秒级**，翻译窗唤起从约 2 秒降到 **288ms**（release 实测 p50，n=14）
- **升级到 Tauri v2**，权限模型、插件体系、更新链路全部换代
- **从 pot-app 一键迁移**老用户配置、历史与插件
- 应用更名为 **Verto**，自动更新与发布产物切到自有仓库

---

### 破坏性变更（Breaking）

- **应用更名 pot / neo-pot → Verto**。产品显示名 `Verto`、二进制名 `verto`、bundle identifier 改为 `com.verto.desktop`。随之变化的还有：配置目录、WebDAV 备份文件夹（`verto`）、托盘 tooltip、通知图标、Anki 牌组名、metainfo id、PopClip / SnipDo 扩展的 identifier 与启动命令。
  **老用户的配置不会被自动继承** —— 为此提供了一键迁移，见下方「新增」。
- **升级到 Tauri v2**。前端 95 个文件迁到 v2 包，Rust 后端整体重写依赖，权限从 allowlist 改为 capabilities 模型。
- **Linux 构建依赖变更**：`libwebkit2gtk-4.0-dev` → `libwebkit2gtk-4.1-dev`（Tauri v2 要求）。自行编译的用户需要更新构建环境。
- **Linux 发布架构收敛到 x86_64 与 aarch64**。上游 3.0.7 提供 amd64 / arm64 / armhf / i386 四种 deb 与 rpm，本版本起只发布 **x86_64** 与 **aarch64** 的 deb / rpm / AppImage。原因是上面那条依赖变更的连锁反应：`libwebkit2gtk-4.1-dev` 在 Debian bookworm 中是 `Multi-Arch: none`，apt 不允许安装外来架构版本，原先基于 `dpkg --add-architecture` 的交叉编译方案已不可行。aarch64 改在原生 arm64 runner 上构建；i686 与 armv7 没有对应的原生 runner，**不再提供预编译包**，这两个架构的用户需自行编译。
- **自动更新源改为 `dreambocn/Verto`**，签名公钥同步更换。从 pot-app 安装的旧版本**收不到** Verto 的更新推送，需要手动安装一次。
- **vite 构建目标 safari11 → safari14**（HeroUI 依赖使用 BigInt 字面量）。

### 新增（Added）

- **从 pot-app 迁移老用户数据**。探测旧配置目录，报告本地配置可用性、历史记录条数、插件数量与 WebDAV 备份可用性；支持本地 / 云端两种来源，同选时先本地铺底再用云端最新备份覆盖。采用拷贝语义，旧 pot-app 目录原样保留。首次启动自动弹窗（仅首启，避免误覆盖已有 Verto 数据），之后可在备份页手动触发。WebDAV 凭据只留在后端，不回传前端。
- **自动备份**。后台定时检查配置变更并打包上传 WebDAV，默认关闭，检查间隔可配。判据是排除窗口几何后的配置内容指纹，窗口移动 / 缩放不会触发备份。支持配置保留份数（默认 10），超出的自动清理，只清理自动备份、不动手动备份。
- **窗口保活策略**。新增三态配置：永久保留 / 闲置超时后销毁 / 关闭即销毁，超时时长可配。
- **配置文件导入 / 导出**（备份页）。
- **打开日志目录 / 配置目录**按钮（关于页）。
- **LLM prompt 模板底座**。抽出 4 个 LLM 翻译服务重复的占位符替换逻辑为纯函数，含单测覆盖。属内部能力铺垫，本版本尚未接入现有服务，行为无变化。

### 性能（Performance）

- **翻译窗唤起 ~2s → 288ms**。翻译 / 识别窗关闭改为隐藏复用，不再销毁 WebView。
- **划词翻译冷启动收敛**。原先建窗与取词串行（取词最坏 1.6 秒，AX 拿不到选区时回退 osascript 起子进程），改为并行；聚焦时机推到取词之后，避免 Verto 抢焦点后取到自己的内容。
- **耗时操作移出主线程**。划词取词与截图 OCR 原先整段跑在主线程上（全局热键回调经 Carbon 装在主线程），会把 UI、已开窗口和托盘一起冻住；图片编解码、起子进程、解压、枚举系统字体等命令也从 UI 线程挪走，并进一步让出 tokio worker，避免低核机器上并发翻译退化成串行。
- **首帧不再等 IPC**。插件目录扫描改为并行且只在真的配了插件类服务时才等待；配置读取从 40+ 次串行 IPC 往返改为一次全量快照。
- **前端体积收敛**。翻译窗口静态加载 1.54MB → 1.03MB JS（−33%）；主 chunk 2137kB → 439kB（vendor 拆分 + 按窗口懒加载）；19 份语言包从静态打包改为按需加载；flag-icons 421KB 全量国旗 CSS 换成按需 SVG，`dist/assets` 从 164 个文件降到 20 个。文档打开到首帧绘制 293ms → 236ms。
- **删除常驻 daemon 空白窗口**，回收一个 WebView 实例（Windows 下对应一组 `msedgewebview2.exe` 进程）。这是 Tauri v1 的遗留写法，v2 的 `AppHandle` 已直接提供显示器查询 API。
- **截图命令从约 2.4s 降到约 0.8s**。`image.save()` 默认走 PNG 最慢的 Adaptive filter（每行试 5 种 filter），对截图这类自然图像压缩收益极小，改用 Fast + Sub filter。
- **首次 / 连续 OCR 的 WebView 冷启动消除**。截图窗口纳入隐藏复用，并在启动时预热（跟随「关闭窗口后」配置回收），出十字框选界面约 1s。
- **release 日志收敛到 Info**，tao / wry / hyper / sqlx 单独压到 Warn。

### 变更（Changed）

- 窗口一次性以最终位置和尺寸建出，消除「先落在屏角 800x600、13ms 后再移到鼠标位置」的中间态。
- 窗口定位锚点对准源文本输入框，鼠标不再压在翻译按钮上。
- 窗口几何计算统一到逻辑坐标（points），修正多屏混合 DPI 下的落点漂移；边界改用 work area，窗口不会被菜单栏和 Dock 压住。
- macOS 首帧铺主题底色，消除深色主题下窗口显示瞬间的白闪。
- macOS 热键配置中 `Alt` 显示为 `Option`，符合平台习惯。存量 `Alt+X` 配置无需迁移（底层是同一个修饰键）。
- 窗口阴影改用 Tauri v2 内置 `set_shadow`，不再依赖第三方 `window-shadows`。
- 打开日志 / 配置目录改走后端命令，路径由后端计算，前端只能在固定枚举里选。
- UI 库替换：`react-beautiful-dnd`（已废弃）→ `@hello-pangea/dnd`；`NextUI` → `HeroUI`（官方改名，API 兼容）。
- Rust 依赖替换：`screenshots`（停更）→ `xcap 0.9`；`reqwest_dav` 0.1 → 0.2（复用 reqwest 0.12，去重原 0.11 重复依赖）。
- Node 21 → 24 LTS，统一 pnpm 版本来源。
- 应用图标全套更新为新 Verto logo（512x512）。
- 中 / 英 / 韩三份 README 以上游文档为基底重写，补充 macOS 未签名说明与 Gatekeeper 绕过步骤。
- 关于页品牌链接、支持邮箱指向 Verto 仓库；metainfo 的 homepage / bugtracker / 截图同步更新。

### 修复（Fixed）

**macOS 平台**

- **托盘「退出」无效**，进程无法结束（实测可连续存活超过 24 小时）。`ExitRequested` 处理器忽略了 `code` 字段而无条件拦截退出，把 `app.exit()` 也一并拦下。连锁影响：macOS TCC 仅在进程启动时读取授权，进程永不重启导致**辅助功能 / 屏幕录制权限授予后始终不生效**。
- **OCR 截图按 ESC 取消、或直接点击未拖拽时，会重复识别上一次的截图**。`screencapture -i` 在这两种情况下退出码仍为 0 但不写文件，原代码仅凭退出码判断成功。
- 托盘图标显示为空白方块（模板渲染模式丢失）。

**跨平台 / 界面**

- **点开部分服务的设置会直接崩溃**，设置界面打不开。识别类 15 个服务中有 12 个的目录名与注册键不一致，配置桶按目录名生成而调用方按注册键索引。已补测试校验两个桶键集合一致。
- **release 包启动即白屏**。vendor chunk 硬切产生 4 个 chunk 级循环依赖。
- **Tauri v2 迁移后白屏**：`fs:allow-watch` 权限缺失导致配置监听 reject，渲染永不执行；配置监听失败现在不再阻塞启动。
- 翻译卡片拖拽 handle 丢失，无法排序。
- 历史页在从未翻译过（表未建）时报 `no such table`。
- 设置页 fontList 命名冲突导致组件崩溃。
- `useConfig` 遇到缺失的 key 时崩溃。
- 自动更新 manifest 字段名不符合 Tauri v2 要求（`name` → `version`）。
- HTTP 兼容层无法识别裸 v1 Body 结构。
- 语言检测漏项（乌克兰语被识别为俄语）。
- 备份 zip 写入使用 `write` 而非 `write_all`，部分写入会损坏备份文件。
- CI 产物名仍写死上游 `pot` 前缀，与 `productName` 不匹配，导致改名和更新清单指向不存在的文件。
- `webview.*.json` 里的更新公钥仍是上游的，签名验证必然失败。
- **Windows 开发 / 运行时（release 前验收发现）**：
  - `pnpm tauri dev` 崩溃：vite 监听 `src-tauri/target` 里被锁定的 `verto.exe` 触发 `EBUSY`，watcher 崩溃连带 dev server 退出。已让 vite 忽略该目录。
  - **Windows 上所有 Tauri IPC 失败**（`missing Origin header`）：建窗时的 `--disable-web-security` 让 WebView2 省略 IPC 请求的 `Origin` 头，Tauri v2 的 IPC 校验拒收全部命令，导致配置加载失败、语言标签显示 `languages.undefined`、翻译/识别不可用。该参数只影响 WebView2（Windows），移除后 Windows 行为与 macOS / Linux 对齐。
  - **翻译窗口整体空白**（按钮、语言选择框全部消失）：`useEffect` 引用了未声明的 `unlisten`，React 卸载整棵组件树。
  - **语言交换按钮崩溃**：`LanguageArea` 误用了未定义的 `secondLanguage`，应为 `translateSecondLanguage`。

**窗口复用重构引入的缺陷（本轮代码审查修复，13 项）**

- **Linux / Windows 上圆角窗口渲染成直角方块**。窗口层背景色被无条件应用（Linux 走 GTK CSS、Windows 走 `WM_ERASEBKGND` 的 `FillRect`），与透明窗口并存时不透明底色会从圆角处透出。背景色现已收敛到 macOS。
- **在设置里新增的服务实例拿不到配置**，每次翻译都因缺少 API key 而失败，且会一直持续到窗口销毁。跨窗口新增的配置要等文件监听（默认 2 秒防抖）才进入本窗口快照，现补上直接读取的兜底路径。
- **服务配置弹窗点「取消」后，废弃的编辑仍会被保存**。未提交的中间态被写进了全局配置快照，重开弹窗会把它当成已保存值显示，切换启用开关时又会整体写回。
- **葡萄牙语 / 挪威语用户在新增设置项上看到原始 i18n key**。自定义回落链会替换而非追加默认回落，链上两种语言都缺的键就直接暴露 key。
- 空闲窗口回收可能销毁刚被热键唤起的窗口，表现为按热键无任何反应，并伴随崩溃。
- 历史记录在一次瞬时数据库错误后会永久停止写入。
- 识别窗口重新截图时，会先显示上一次的图片和识别结果，等新图传完才替换。
- 启动链任一环节失败会留下一个永久空白、无法调试的窗口。
- 自动备份此前会无限堆积全量包，且被窗口移动 / 缩放误触发。
- 数字设置项无法清空重填，且会显示一个后端实际不会采用的值。
- 翻译时对共享配置对象的原地写入（潜在污染）。
- 窗口事件投递失败会导致进程崩溃，现改为记录日志。

### 移除（Removed）

- 常驻 daemon 空白窗口及其构建入口。
- `window-shadows` 依赖。
- pot-app 专属 CI job（homebrew / winget / trigger-docs-update）。
- 关于页的 pot-app 社区入口（QQ 频道 / 群）。
- 关于页已下线功能对应的 i18n 死键。
- 停止跟踪 `src-tauri/gen/`（Tauri v2 构建生成物）。

### 工程基建（不影响终端用户）

- 建立基线护栏：`tsconfig` / eslint flat config / vitest / clippy / rust-toolchain，CI 新增 lint + typecheck + test + clippy 门禁。
- 类型化 invoke 边界：20 个 Rust 命令的 typed 封装，收敛全部裸 `invoke` 调用；新增四类服务契约类型。
- 开启 TypeScript strict 模式（仅约束 `.ts`/`.tsx`，随组件迁移自动扩面）。
- 测试规模：前端 34 个用例、Rust 16 个用例。
- 服务运行时与配置界面拆分，断开运行时反向依赖界面的循环。
- 新增 `docs/`：重构路线图、各阶段 PLAN、冒烟清单、上游服务可用性探测记录。

---

## 平台差异说明

- **macOS Live Text**：识别窗口左侧的截图可以直接选中其中的文字并复制，这是 macOS 13+ 的系统能力（WKWebView 默认开启），**Windows 与 Linux 没有**。那两个平台上只能整张复制图片。
- **系统 OCR**：三个平台走各自实现（macOS 随包二进制、Windows 系统 OCR API、Linux tesseract），识别结果不完全一致。
