# dsh-session-cleaner

**简体中文 | [English](README.en.md)**

把「DSH 会话清理」装进 DSH 桌面版：侧栏每个会话的 `···` 菜单里多一项红色的**删除**（当前位于“归档”之前），一键移入回收站；侧栏底部有**会话回收站**入口，支持搜索、恢复与彻底删除。

0.8.8 保留安全优先策略，当前验证基线为 DSH `0.4.0-rc.1`（在该宿主上逐项复核接口）；`engines.dsh` 只声明允许加载的版本下限 `>=0.2.2-rc.5`，不设上限，验证基线不等于最低版本：普通删除只处理已经退出的**冷会话**；如果会话仍被 DSH 打开或保留在最近浏览中，会先弹出明确警告，确认后通过 DSH 官方 `AgentHandle.dispose()` 停止并关闭会话，再移入回收站。句柄捕获同时覆盖旧版 `AgentLoop` 入口与 0.4.0 的 `ctx.agents` 注册表入口（`create` / `resume` / `createFromData`）。SQLite、未知后端或自定义存储根目录仍会直接拒绝。删除时会同步处理工作区记账槽位、置顶、归档标记、投影缓存行（含 `.bak` 备份）及其子代理树。恢复时逐项还原，包括侧栏原位置；活动定时任务先暂停，恢复时重新启用，只有彻底删除才会永久移除。**alpha 版未做完整兼容性测试，不承诺支持；版本范围不设上限，fail-closed 兜底。**

## 截图

![会话 ··· 菜单里多出红色的删除项](assets/menu-delete.jpg)

会话 `···` 菜单里多出红色的**删除**（当前位于“归档”之前）。

![会话回收站面板：标题与正文搜索、工作区筛选、排序、恢复与彻底删除](assets/recycle-bin.jpg)

**会话回收站**：标题/正文搜索、工作区筛选、排序、恢复与彻底删除。

![查看对话记录：逐轮提问与助手回复](assets/chat-log.jpg)

**查看对话记录**：逐轮提问与助手回复，Markdown 渲染，超长回复中间省略。

以上图片由本仓库根目录的 `screenshots.json` 声明（插件市场详情页按它展示），路径相对该文件、指向仓库内的图片。

## 下载

到 [Releases 页面](https://github.com/jackxiao17/dsh-session-cleaner/releases/latest) 下载最新版压缩包并解压，得到 `dsh-session-cleaner/` 文件夹；也可以 `git clone` 本仓库。

## 安装

1. 把 `dsh-session-cleaner/` 整个文件夹拷到 `~/.dsh/profiles/desktop/local/` 下（Windows 即 `C:\Users\你\.dsh\profiles\desktop\local\dsh-session-cleaner\`）
2. 编辑 `~/.dsh/profiles/desktop/package.json`：
   - `dependencies` 里加一行：`"dsh-session-cleaner": "file:./local/dsh-session-cleaner"`
   - `dsh.profile.bundles` 数组里加一项：`"dsh-session-cleaner"`
3. 在该目录跑一次 DSH 自带的 pnpm：
   ```
   node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop
   ```
4. 重启 DSH 生效；在 DSH 的插件管理页可见

## 兼容性

- **版本口径**：`engines.dsh` 是宿主检查的加载版本范围（当前下限 `>=0.2.2-rc.5`，不设上限）；**验证基线**是本轮逐项复核接口时使用的 DSH 版本，当前为 `0.4.0-rc.1`，它**不是**最低支持版本。0.2.2-rc.5 兼容下限仍保留，0.3.x 预发布线已复核至 rc.5，0.4.0 预发布线已复核至 rc.1；未来大版本由 fail-closed 设计兜底。**alpha 版未做完整兼容性测试，不承诺支持。**
- **支持范围**：默认 JSONL Session 后端与默认 sessions root；投影缓存按默认 JSON storage 布局处理。子代理树会一并处理。
- **安全拒绝**：普通删除遇到 live 会话会先要求确认；强制关闭后仍有活动后台任务、终端或无法获得官方销毁句柄时返回 `409`。SQLite、未知 Session 后端或自定义 sessions root 同样拒绝操作。
- **Node.js**：`>=24.9.0`（保留更早宿主的兼容下限；DSH 0.4.0-rc.1 自身要求 Node `^24.22.3 || >=26.13.1`，由宿主保证）。
- **验证状态**：自动化测试命令见下文；真机验证平台、覆盖范围和结果以对应版本的发版记录为准。
- **DSH `0.2.2-rc.5` 之前的版本不受支持（由版本下限拒绝加载）；版本范围不设上限**——插件全链路 fail-closed：宿主更新的大版本上最坏是功能降级或拒绝操作（提示重启或升级插件），不会产生假成功。升级大版本后若出现菜单消失或操作报错，请先升级插件；回收站数据仍保存在 `~/.dsh/dsh-session-cleaner/trash/`。

## 用法

1. 点会话 `···` → **删除**：冷会话直接移入回收站，顶部提示“✓ 会话已删除至回收站”。
2. 已打开/最近浏览会话：普通删除会弹出二次警告；确认“强制删除”后，插件通过 DSH 官方句柄停止并关闭该会话，再移入回收站。可能中断当前回答。分叉会话（Fork）同样适用。若插件没有捕获到官方句柄，会提示完整重启 DSH 后重试；从不受支持的入口直接创建的 Agent 暂不支持强制删除。
3. **会话回收站**（侧栏底部按钮）：
   - 搜索：标题实时过滤；勾选「搜正文」后按关键词搜提问与回复内容
   - 工作区筛选、按删除时间/标题/大小/轮次排序（可倒序）
   - 勾选后底部**恢复所选 / 彻底删除所选**（有确认），也可一键清空
4. **查看对话记录**：每条会话的“查看对话记录”打开逐轮提问与助手回复（Markdown 渲染，超长回复中间省略，正文关键词仍可搜到）。
5. 恢复：目录搬回原位、记账挂回原工作区**并回到原来的槽位**、投影缓存行还原、置顶与归档状态还原；删除时暂停的活动定时任务会重新启用。
6. 回收站保留 **30 天**：启动时清一次，之后每 **6 小时**清一次；面板会显示下次自动清理的时刻。

## 删除 / 恢复 / 彻底删除，各自动了什么

| 位置 | 移入回收站 | 恢复 | 彻底删除 |
|---|---|---|---|
| `<dshHome>/sessions/<项目段>/<会话id>/` | 整体 `rename` 到回收站（同盘瞬时，不复制） | 搬回原位 | 删除 |
| 工作区记账号位 `workspace.json` → 工作区的 `sessionIds` | 摘掉槽位（并记下后继会话作为锚点） | 挂回并**插回原位置** | — |
| 全局归档集合 `archivedSessionIds` | 摘掉（并记下删除前是否归档） | 按原状态还原 | — |
| 全局置顶集合 `pinnedSessionIds` | 摘掉（并记下原次序） | 按原次序还原 | — |
| 投影缓存行 `storages/session_projcache/sessions/<id>.json` | 通过宿主存储域删除，快照留原文 | 原文写回（文件 + 宿主内存表） | 复查并清掉（含 `<id>.json.bak.*`） |
| 绑定该会话的定时任务（`schedule` 域） | 活动任务暂停，历史任务保留 | 重新启用删除时处于活动状态的任务 | 清掉（活动、暂停及已结束的历史行） |
| 它的子会话（`origin: subagent` + `parentSession` 指向它） | 一并搬进回收站的 `.children/`，各自留快照 | 一并还原（目录/槽位/缓存行/置顶/归档） | 一并清掉（缓存行 + 定时任务 + 空工程目录） |
| `<dshHome>/sessions/<项目段>/` 工程目录 | — | 需要时重建 | 空了就删掉 |

## 已知边界

- DSH 的插件接口没有官方稳定性承诺；遇到不支持的宿主契约时，0.8.3 优先安全拒绝，而不是降级成私有拆除。
- 回收站会占磁盘空间（面板顶部显示总占用），靠 30 天保留期兜底。
- **live 会话必须确认**：普通删除不会直接拆除 live Agent；强制删除也必须获得官方 `AgentHandle`，按子→父顺序关闭后再检查后台任务与终端。缺少句柄、关闭超时或关闭后仍 live 时拒绝移动文件。强制删除不是事务：若关闭后的检查失败，会话可能已经关闭，但不会移入回收站。
- **子代理安全门禁**：使用官方目录与 `drainDescendants`，drain 后仍 running 或 capacity 非零时拒绝；rc5 没有 `capacityOf` 时，改用官方 live 注册表确认整棵已知子代理树已清空。非 root 子代理不直接强制删除，以免误停同树其他成员。
- **无官方句柄的 live 会话限制**：插件捕获 `createAgent`、`resume` 和 `createFromData` 返回的官方 `AgentHandle`，覆盖普通创建、恢复与 Fork。由其他插件绕过这些入口直接注册的 Agent 仍没有句柄，需关闭会话或重启 DSH 后再删除；普通冷会话不受影响。
- **只支持默认 JSONL + 默认 sessions root**：SQLite、未知后端或自定义 sessions root 会触发 `409`，不会产生“报成功但真实日志没动”的回收项。自定义 storage route 不在支持范围。
- **会话 ID 范围**：插件回收站与元数据文件使用原始会话 ID，因此暂只支持文件系统安全的标准 `session-<uuid>` 等 ID；含 Unicode、路径分隔符或 Windows 特殊字符的配置/导入 ID 会被明确拒绝。
- **并发边界**：目录移动前会做最终 cold 复查，但 DSH 尚未提供公开的会话 reserve/lease 接口，因此检查与 rename 之间仍存在极小的跨系统竞争窗口；删除前先关闭会话最稳妥。
- **定时任务可逆性**：活动任务在 trash 时暂停、restore 时恢复；如果任务是一次性且已过执行时间，宿主可能无法恢复原执行语义，此时会明确提示。purge 才永久删除任务。
- **恢复不保证与删除前逐字节相同**：归档会话仍回到归档列表；原锚点会话已被删除时，恢复后停在侧栏顶部并如实回报。
- **同 id 有两份日志目录时拒绝操作**：插件会列出路径，避免删一份、留另一份却报成功。
- **崩溃安全**：快照先写、文件后搬；启动时双向对账，未搬完的条目按全有或全无回滚；恢复途中若文件已回家而元数据未写完，会从快照续恢复缓存、工作区、置顶/归档与定时任务，而不是直接丢快照。
- **0.7.0 移除了两个没人调用的 HTTP 端点**：`POST /delete` 与 `POST /status`。删除只有“移入回收站 → 彻底删除”一条链。
- 实现使用跨平台 `node:fs` / `node:path` API；真机验证平台与结果以发版记录为准。

## 卸载 / 回滚

1. 从 `~/.dsh/profiles/desktop/package.json` 里删掉 `dsh-session-cleaner` 的 dependencies 行、bundles 行
2. 在该目录跑 `pnpm install`（用 DSH 自带的：`node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop`）
3. 重启 DSH。本地文件可整个删掉 `~/.dsh/profiles/desktop/local/dsh-session-cleaner\`

## 开发与同步（源码在别处迭代时看这节）

本仓库就是插件的开发源码。改完代码后，DSH **不会**自动加载新版本，必须手动把整个插件文件夹覆盖拷贝到以下**两处**，再重启 DSH：

1. `~/.dsh/profiles/desktop/local/dsh-session-cleaner\`（安装源，Windows 即 `C:\Users\你\.dsh\profiles\desktop\local\` 下）
2. `~/.dsh/profiles/desktop/node_modules/dsh-session-cleaner\`（DSH 实际加载的目录）

要点：

- **纯代码改动不需要重跑 pnpm install**，覆盖文件 + 重启 DSH 即可。只有第一次安装、或改了 package.json 的依赖时才需要再跑一次：`node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop`
- **为什么必须拷两处**：这两个目录里的同名文件是硬链接关系（同一份磁盘数据），但如果拷贝方式是"先删旧文件再放新文件"（不少工具的安全保存就是这个行为），硬链接会被切断，结果 local 是新版、node_modules 还是旧版，DSH 加载的仍是旧代码。两处都覆盖就不会有这个问题。
- **迭代时顺手把版本号升一位，共两处**：`package.json` 的 `version`，以及 `lib/index.js` 里的 `buildId`。插件启动时会在日志里打印 `dsh-session-cleaner v<版本号>`，重启后一眼就能确认新版本真的生效了（2026-10 出过 `package.json` 已升、`buildId` 忘升导致日志仍显示旧版号的问题，两处务必一起改）。
- 改动确认无误后提交推送到本仓库，保证 GitHub 上的代码和你本机跑的一致；发版时标签、Release 与 zip 包里的版本号也要跟着对齐。

### 一键发版脚本

`scripts/release.ps1`（Windows）与 `scripts/release.macos.sh`（macOS）是维护者工具，不参与插件运行，也不会被装进发行包。`package.json` 的 `files` 包含 `lib`、`cordis.patch.yml`、`icon.svg`、`locale`、`assets`、`screenshots.json` 与两份 README。两个脚本按顺序做完这几件事：

1. 校验 `package.json#version` 与 `lib/index.js#buildId` 一致（不一致直接报错，防止再出现"日志显示旧版本号"）；
2. 打包出 `dsh-session-cleaner-<版本>.zip` 并打印 SHA256；
3. 覆盖同步到 `~/.dsh/profiles/desktop/` 下的 `local/` 与 `node_modules/` 两处；
4. `git commit` → 打 `v<版本>` 标签 → 推送 main 与标签；
5. 更新仓库 About（取 `package.json#about`，缺省回退 `description`；超过 GitHub 的 350 字符会直接报错）；
6. 创建 Release（标题统一为 `dsh-session-cleaner v<版本>`）并上传 zip。

Windows（PowerShell）：

```powershell
# 先干跑看一遍将要做的事（不改 profile、Git 或远端；会生成本地 zip）
pwsh -NoProfile -File scripts/release.ps1 -DryRun

# 正式发版
pwsh -NoProfile -File scripts/release.ps1
```

macOS：

```bash
# 先干跑看一遍将要做的事（不改 profile、Git 或远端；会生成本地 zip）
bash scripts/release.macos.sh --dry-run

# 正式发版
bash scripts/release.macos.sh
```

Windows 参数：`-SkipGit`、`-SkipSync`、`-SkipAbout`、`-SkipRelease` 可分别跳过某一步；`-Proxy ''` 关闭代理（默认走 `http://127.0.0.1:7890`）；`-Token` 或环境变量 `GH_TOKEN` 指定令牌，都没有时脚本会尝试读取 Windows 凭据管理器里 `git:https://github.com` 的令牌（只放环境变量，不打印、不进命令行历史），仍取不到则跳过 About/Release 并提示手工上传。

macOS 参数：`--dry-run`、`--skip-git`、`--skip-sync`、`--skip-about`、`--skip-release` 可分别跳过对应步骤；`--proxy URL` 指定 GitHub API 代理（默认直连，遵循 `curl` 的环境代理）；`--dsh-home DIR` 指定 DSH 主目录（默认 `${DSH_HOME:-~/.dsh}`）。git 推送使用现有 remote（SSH 即可）；About/Release 两步需要已登录的 `gh`，或 `GH_TOKEN`/`GITHUB_TOKEN`，或 macOS Keychain 中保存的 GitHub HTTPS 凭据；只有 SSH 密钥时会跳过这两步并提示手工操作。

### 改完代码先跑一遍验证台

在仓库根目录运行：

```powershell
npm test
```

也可以分别运行维护者脚本（不参与插件运行、不会装进发行包）：

```powershell
node scripts/verify-compat.mjs
node scripts/verify.mjs
node scripts/verify-safety.mjs
node scripts/verify-force-delete.mjs
node scripts/verify-client-layout.mjs
node scripts/verify-client-behavior.mjs
```

`verify-compat.mjs` 锁定版本范围与验证基线；`verify.mjs` 覆盖基础删除/恢复/缓存/并发/对账/保留期、workspace v3 主目录读取与 Client 注册；`verify-safety.mjs` 覆盖实时会话、后端、定时任务、Fork 强制删除、0.4.0 `ctx.agents` 句柄链路、无 `capacityOf` 的旧宿主回落与恢复崩溃安全；`verify-force-delete.mjs` 锁定官方句柄捕获（旧版 `AgentLoop` 的 `createAgent` / `resume` / `createFromData` 与 0.4.0 `ctx.agents` 的 `create` / `resume` / `createFromData`）和强制销毁边界；`verify-client-layout.mjs` 锁定侧栏布局；`verify-client-behavior.mjs` 锁定彻底删除反馈与强制删除确认。全部通过后再发版。

## 更新记录

### 0.8.8（DSH 0.4.0-rc.1 验证基线，修复新版强制删除）

- **修复 DSH 0.4.0 的强制删除句柄捕获**：新版 `AgentLoop` 不再提供 `createAgent` / `resume` / `createFromData`，`AgentHandle` 改由 `ctx.agents.create()` / `resume()` / `createFromData()` 返回。插件新增 `AgentRegistry` 捕获路径：旧宿主仍优先包装 `AgentLoop`（保持原行为），检测到新版 `AgentLoop` 形态时改为包装 `ctx.agents` 的三个创建方法。已打开会话的普通删除恢复 `forceAvailable`，确认后仍先走官方 `AgentHandle.dispose()` 再移入回收站；Fork（`createFromData`）同样覆盖。
- **适配 workspace 存储域 v3**：`Workspace.path` 被移除后，删除快照改从 `registry.environments.mainDirectory(defaultEnvironmentId)` 记录工作区主目录；恢复时按 `workspaceId` 挂回，并保留按主目录匹配的兼容兜底。
- **验证基线更新为 DSH 0.4.0-rc.1**：逐项核对了 `v0.4.0-alpha.1` 至 `v0.4.0-alpha.3` 的升级指南及运行中的 Host / Client 服务、事件、存储与 UI slot；Session v4、JSONL 路径、投影缓存、schedule v3、workspace 记账与客户端加载保持兼容。`engines.dsh` 仍只声明下限 `>=0.2.2-rc.5`、不设上限。
- **回归新增**：`verify-compat.mjs` / `verify-force-delete.mjs` 覆盖 0.4.0 `ctx.agents` 句柄捕获、参数透传与卸载恢复；`verify-safety.mjs` 新增无旧 `AgentLoop` 创建方法的 `create` / `resume` / `createFromData` 强制删除链路与 workspace v3 场景；`verify.mjs` 新增 workspace v3 主目录快照用例。全量自动化测试通过。

### 0.8.7（DSH 0.3.0-rc.5 验证基线，修复 Fork 会话强制删除）

- **修复 Fork 会话的官方句柄捕获**：0.3.0 的会话 Fork 通过 `ctx.agents.createFromData()` 创建 Agent。插件此前只包装 `agentLoop.createAgent` / `resume`，未记录 `createFromData` 返回的 `AgentHandle`，因此已打开的 Fork 会话会被误报为“没有可用的官方销毁句柄…配置驱动 Agent”。现在三条入口都会捕获；老宿主没有 `createFromData` 时仍照常加载和捕获另外两条。错误提示也不再武断归因于配置驱动 Agent。
- **验证基线更新为 DSH 0.3.0-rc.5**：复核 Host 服务、事件、客户端 slot、ui-primitives 导出、Session v4 与投影缓存布局；从 rc2 到 rc5 没有发现影响本插件其他链路的接口变更。`engines.dsh` 保持 `>=0.2.2-rc.5`、不设上限。
- **明确版本口径**：`engines.dsh` 是允许加载的版本范围下限；验证基线是实际逐项复核过的宿主版本，不是最低版本。
- **回归新增**：`verify-force-delete.mjs` 验证 `createFromData` 句柄捕获与卸载恢复；`verify-safety.mjs` 覆盖 live Fork → 强制关闭 → 移入回收站的接口链路。全量自动化测试 413 项通过。

### 0.8.6（DSH 0.3.0-rc.2 复核，修复 side/rewind 会话与跨平台测试）

- **兼容基线推进到 DSH 0.3.0-rc.2**：0.3.0-rc.1 → rc.2 的上游升级项只涉及 Computer Use；复核 Host 服务、事件、客户端 slot、ui-primitives 导出、Session v4 与投影缓存布局后，删除/恢复链路无需额外改动。
- **修复 v4 header 的 origin 兼容**：`origin` 校验由仅接受 `subagent` 扩展为接受 `subagent` / `side` / `rewind`，与 DSH 0.3.0 的 `SessionOrigin` 对齐。此前 `side` / `rewind` 会话会在工件定位阶段报“会话工件 v4 header 校验失败”，无法删除；未知 origin 仍会被拒绝。
- **验证脚本跨平台**：`verify.mjs` 与 `verify-safety.mjs` 的 fixture 改为按当前平台选择绝对 cwd，不再写死 Windows 盘符路径；新增 `side` / `rewind` header 解析以及删除/恢复回归用例。
- **验证**：全量自动化回归通过（含新增的 `side` / `rewind` 解析与删除/恢复用例）。
- **维护**：新增 `scripts/release.macos.sh`，在 macOS 上执行同一套发版流程（版本校验、zip、profile 同步、git 标签/推送；About/Release 需要 `gh` 登录或 `GH_TOKEN`，仅 SSH 密钥时会跳过这两步并提示）。
- **其余不变**：删除/恢复/彻底删除、回收站数据与 HTTP API 均未变；`engines.dsh` 仍只声明下限 `>=0.2.2-rc.5`。

### 0.8.5（兼容基线推进到 DSH 0.3.0-rc.1）

- **兼容基线更新**：按 0.3.0-rc.1 真机逐项复核——Host 服务（webServer / workspaceRegistry / sessions / agents / sessionPersistence / schedule / subagents / terminals / jobs / storageDomain / dshHomePath / connection）、事件（agent/disposed、session/disposed）、客户端 slot（shell.overlay、sidebar.footer.action、sidebar.workspaces.session.menu.item）与 ui-primitives 组件导出全部对齐；会话日志格式仍为 v4，投影缓存域 `session_projcache/sessions` 布局未变。
- **官方句柄捕获路径复核**：0.2.3 alpha 线起 `AgentLoop` 工厂方法转为内部调用、句柄改由 `ctx.agents` 注册表分发；注册表经工厂 shim 动态读取宿主方法，插件的包装捕获与 `AgentHandle.dispose()` 强制删除链路在 0.3.0-rc.1 上保持有效。
- **版本范围改为下限单写**：`engines.dsh` 由 `>=0.2.2-rc.5 <0.3.0` 调整为 `>=0.2.2-rc.5`——宿主不再因版本越界拒绝加载本插件（0.3.0 正式版起生效）；不设上限意味着 0.4.0 及以后的宿主上插件仍会加载，fail-closed 设计保证最坏只是功能降级/拒绝操作而非数据损坏，上限仅在真的大版本破坏兼容或放弃老宿主支持时才需要重新声明。
- **已知差异（零功能影响）**：0.3.x 客户端 `sessions` 服务移除了 `refresh()`，恢复会话后侧栏显示改由宿主自身推送流兜底（重启 DSH 必然刷新，数据不受影响）；宿主 `sessionProjectionCache.remove()` 已移除，插件原有的存储域表 + 文件删除兜底路径不受影响。
- **零代码逻辑改动**：删除/恢复/彻底删除、回收站数据与 HTTP API 均未变；验证台断言已随版本与范围同步更新。

### 0.8.4（弹窗配色对齐 DSH 层色阶，修复深色跳档）

- **修复深色模式跳档**：回收站/详情/确认弹窗面板原用 `--dsw-alias-bg-overlay`（深色为 700 中灰），对着 950 近黑的应用底色发亮、有"补丁感"；控件原用 `--dsw-alias-bg-base`（深色为 950 近黑），在弹窗内再跳一档。
- **改用层色阶令牌**：面板底色改 `--dsw-alias-bg-layer-2`（深色=850，与应用表面同族；浅色=00 纯白，弹窗由浅灰升级为白底）；控件底色改 `--dsw-alias-bg-layer-3`（深色=800，与 DSH 内容页卡片同阶；浅色=00，零变化）；`.scl-panel` 类补一层 layer-2 兜底背景。
- **零功能改动**：仅调色板取色与一行 CSS 兜底；删除/恢复/彻底删除逻辑、HTTP API、locale 均未变；客户端回归（layout/behavior/compat）全部通过，全量验证台按发版流程运行通过。

### 0.8.3（修复 alpha.2 Connection 动态注入兼容）

- **修复 Issue #1**：alpha.2 上所有删除操作会报 `cannot get property "connection.authentication" without inject`。原因是 0.8.2 新增的 `connection.admit()` 在 Cordis traceable 代理中访问嵌套认证服务时，缺少对应注入上下文。
- **动态可选注入**：rc5 继续直接调用 `connection.admit()`；当宿主提供 `connection.authentication` 时，动态注入完整上下文后再调用 `connection.admit()`。没有把嵌套服务加入顶层硬依赖，避免 rc5 因缺少该服务而无法加载。
- **回归与集成验证**：新增 Issue #1 回归用例；使用 alpha.2 真实 Cordis + Connection 服务完成 `/health` 集成验证并返回 200；rc5 真机删除/恢复验证通过。全量共 394 项通过。

### 0.8.2（恢复 DSH 0.2.2-rc.5 稳定版兼容）

- **修复回退稳定版后插件被禁用**：`engines.dsh` 调整为面向稳定版的 `>=0.2.2-rc.5 <0.3.0`，Node 基线对齐为 `>=24.9.0`。重新安装 DSH 后需确保插件仍在 profile 的 bundles 列表中。
- **明确兼容口径**：仅针对稳定版更新，当前兼容基线为 rc5；alpha 版未做兼容性测试，不承诺支持，不再通过版本范围声明预发布版兼容。
- **修复 rc5 强制删除被误拒**：rc5 提供 `listDescendants` / `drainDescendants`，但没有较新宿主才有的 `capacityOf`。现在有该接口时继续检查 capacity；没有时改为 drain 后核对官方 live Agent/Session 注册表，发现任一已知子代理仍 live 就拒绝关闭根会话和移动文件。
- **安全回落不降级**：官方目录 diagnostic、depth 超限、drain 后 running、capacity 非零、live 残留等原有拒绝条件全部保留。
- **补上关闭后的终端复查**：强制 dispose 后用原 Agent 对象再次调用 `terminals.hasOwnerActivity`；若终端仍活动则拒绝移动文件，确认文案也明确“可能已关闭但未进入回收站”。
- **HTTP API 接入宿主鉴权**：所有端点先经过 `connection.admit` 的 Host/Origin 与浏览器认证检查，未认证请求返回 401/403，避免绕过 DSH `/api` 的删除旁路。
- **定时任务彻底删除增加版本冲突保护**：`edit(delete)` 携带 `expectedUpdatedAt`；任务在列举后被修改或改投其他会话时返回冲突并保留回收站快照。
- **归档状态走官方生命周期**：trash/restore 优先调用 `workspaceRegistry.unarchiveSession` / `archiveSession`，确保其他插件能收到归档事件。
- **移动前最终冷会话复查**：在 schedule 暂停和元数据写入之后、目录 rename 之前再次检查 Agent/Session、后台任务与终端，阻止已重新打开的会话被搬走。
- **修正当前会话提示**：插件加载前已打开的会话会明确提示完整重启后再试；错误提示只显示一个 X，不再重复。
- **回归扩展**：覆盖 rc5 无 `capacityOf`、live 残留、drain 期间新子代理、关闭后终端、API 鉴权、schedule 冲突、归档事件和移动前复活会话；全量共 391 项通过。

### 0.8.1（强制删除已打开/最近浏览会话）

- **修复存量会话无法删除**：当前会话和打开后切走的会话仍会被 DSH 保留为 live；普通删除现在弹出明确警告，确认后通过官方 `AgentHandle.dispose()` 关闭后再移入回收站。
- **安全边界不降级**：没有官方句柄、句柄身份不匹配、关闭超时、关闭失败或关闭后仍 live 时，拒绝移动文件并给出明确提示。
- **子代理按子→父处理**：强制删除前预检整个子代理树，任一 live 成员缺少官方句柄时不拆除任何成员；live root 先走官方 `drainDescendants`，drain 后仍 running 或 capacity 非零时拒绝。
- **关闭后缓存检查点**：等待家族 Session 的官方投影缓存写入完成后再读取快照，避免恢复时带回旧缓存。
- **新增确认浮层**：复用主题与 `shell.overlay`，请求期间禁用按钮，避免重复提交。
- **回归扩展**：新增官方句柄捕获、销毁顺序、超时、拒绝、仍 live、活动任务与 Client 二次确认测试；全量共 360 项通过。
- **真机强制删除验证通过**：Windows Desktop + DSH 当时的 `0.2.3` 预发布测试宿主，对已打开后切走的真实 JSONL v4/zstd 会话完成普通删除警告 → 强制关闭 → 移入回收站 → 恢复 → 侧栏显示；日志与缓存 SHA256 逐字节一致，回收站快照和目录清理正确。该结果仅作历史记录，当前 alpha 版未做兼容性测试。

### 0.8.0（安全优先）

- **修复恢复崩溃窗口**：文件已搬回但元数据未写完时，启动对账会从快照续恢复缓存、工作区、置顶/归档与定时任务；子会话部分恢复后可安全重试，父子按原顺序恢复；元数据未完整恢复时保留快照，原位与回收站出现重复副本时拒绝覆盖。
- **彻底删除不再假成功**：前端逐项检查 `deleted`，批量删除或清空只要有一项失败就显示具体失败项，不再提示“已彻底删除/已清空”。
- **恢复完整按钮宽度**：回收站插槽改为占满宿主底部 Flex 的剩余空间，不再按文字内容收缩；主题切换按钮保留自己的座位。
- **收起态保持 36px**：侧栏折叠为 rail 时仍使用固定 36px 图标位，不参与宽栏拉伸。
- **新增布局与行为回归测试**：`npm test` 现在同时运行基础、安全、Client 布局和彻底删除反馈四组验证。

- **仅处理冷会话**：检测到 live Agent、未正常关闭的 live Session 或活动子代理树时返回 `409`，不再用 `scope.dispose + store.delete` 绕过宿主完整生命周期。
- **存储后端 fail-closed**：只支持默认 JSONL + 默认 storage root；SQLite、未知后端或自定义 root 会明确拒绝，避免假成功。
- **定时任务可恢复**：移入回收站时暂停活动任务，恢复时重新启用；彻底删除才永久移除任务。
- **事件与校验加固**：不再为冷会话伪造 `session/disposed`；补强 v4 header、子代理 `origin`、路径身份与深度检查。
- **菜单与文档同步**：当前 Delete 位于 Archive 之前；Node 要求更新为 `^24.22.3 || >=26.13.1`；当时仅声明适配 `0.2.3` 预发布测试宿主，不再声明兼容 0.2.2 及更早版本。该范围已被 0.8.2 的稳定版口径替换。
- **验证台升级**：新增 `scripts/verify-safety.mjs`、`scripts/verify-client-layout.mjs` 与 `scripts/verify-client-behavior.mjs`，并可用 `npm test` 一次运行基础、安全、Client 布局与批量删除反馈回归。
- **真机验证通过**：Windows Desktop + DSH 当时的 `0.2.3` 预发布测试宿主，使用专用 JSONL v4/zstd 冷会话完成删除→恢复→再次删除→彻底删除；日志与缓存哈希逐字节一致，实时会话安全返回 `409` 且无副作用，测试数据零残留。该结果仅作历史记录，当前 alpha 版未做兼容性测试。

### 0.7.9（适配 DSH 0.2.2-rc.5 + 三处数据安全修复）

- **兼容性复核：DeepSeek Harness `0.2.2-rc.5` 全量源码逐项核对 + 真机接口实测**（`/session-cleaner/api/health`、`/trash/list` 均 200）：`0.2.2-rc.2 → 0.2.2-rc.5` 之间只有 `v0.2.2-rc.3` / `v0.2.2-rc.4` 两节升级指南、且均不触及会话生命周期与存储面，Host 服务、前端 slot、日志格式 v4、投影缓存域、`schedule` 与 `webServer` 契约全部对齐，无不适配项
- **修掉「没删完的删除」被当成正式条目清掉的问题**（本次最要紧的一条）：Windows 上 rename 会撞 EBUSY，快照已写、但文件还没搬进回收站的 `prepared` 条目，此前会被保留期清理和「清空回收站」当成已删除的会话，跟着清掉其实还活在家中的会话的投影缓存行与全部定时任务。现在 prepared 不进列表、不进自动清理，彻底删除时按启动对账同一条裁决——能整棵搬回去就搬回去再撤快照，全在回收站才继续清
- **四个 rename 点加 Windows 退避重试**（EBUSY / EPERM / ENOTEMPTY / EACCES 最多 8 次，50ms 指数退避、2s 封顶）——上一条的主要诱因就此消除
- **移入回收站时当场停掉进行中的定时任务**：会话日志即将不在原位，到期任务只会一次次失败（宿主只记 warn、不重试也不删行）；历史行原样保留，彻底删除时照旧清。任务的 `create` 无法原样重建，所以这一步不可逆，但与宿主归档会话走的是同一条路径
- **`readMeta` 对截断 / 坏字节的快照容错**：损坏的 meta 现在与"不存在"一致地返回 404 session-not-found，不再裸 500；详情与恢复端点不再把原始 SyntaxError 抛给调用方
- 验证台同步新增 prepared 误删、恢复中断残留、损坏快照等保守处理用例：**248 项通过 / 0 失败**

### 0.7.8（适配 DSH 0.2.2-rc.2 + macOS 浮层拖拽区）

- **兼容性复核：DeepSeek Harness `0.2.2-rc.2` 源码逐项核对 + 真机接口实测**（`/session-cleaner/api/health`、`/trash/list` 均 200）：`rc.1 → rc.2` 的 19 项升级全部过了一遍，只有 `window-drag-regions` 命中本插件
- **修掉 macOS 上回收站浮层会拖窗口的问题**（`0.2.2-rc.2` 的 `window-drag-regions`）：Electron 的 app-region 按几何矩形算，覆盖 `data-window-drag` 行的浮层必须自己声明排除区。三个全屏浮层（回收站列表、对话详情、确认弹窗）现在都带 `data-window-drag-exclude`，打开时顶部条不再落到侧栏的拖动区
- **`session/disposed` 回落事件改传真实 Session**：宿主签名是 `(session: Session)`，投影缓存按对象身份记账；以前 detach 失败时传 `{id}`，现在有 live 句柄就传句柄，只有冷会话才退回 id 形状
- **工件扫描补齐旧格式**：`ARTIFACT_NAMES` 增加 `session.v1.jsonl(.zstd)` 与 v2–v4 的纯文本变体，`compression: 'none'` 的 profile 和遗留 v1 目录也能识别
- **macOS 玻璃底色改引宿主令牌**：`--dsw-specific-sidebar-glass-fill` / `hover` / `collapsed-*`，浅色深色与收起态都跟随主题，不再硬编码四个十六进制色
- `package.json` 增加 `engines.dsh: ">=0.2.2-rc.2 <0.3.0"`：宿主插件兼容性检查现在能识别不匹配并提示，而不是静默加载
- 验证台同步增加浮层拖拽属性与旧格式工件的断言：**226 项通过 / 0 失败**

### 0.7.7（插件页只显示简介，不再铺整篇 README）

- **修掉插件页把整篇 README 当详情文档展示的问题**：宿主的文档顺序是「`locale/<语言>.json` 里的 `meta.detail` → 包内 README → 仓库 README（仅市场条目）」。此前没有 `meta.detail`，页面就回落到包内 README，一屏全是安装步骤和更新记录
- 新增 `locale/detail.zh.md` / `locale/detail.en.md`，并在两个 locale 文件的 `meta.detail` 里指向它们；插件页现在只显示一段简介 + 指向 GitHub 的完整说明入口，README 仍原样留在仓库与压缩包里
- 打包清单带上 `locale/*.md`：`files` 改为整个 `locale` 目录，`exports` 增加 `./locale/*.md`

### 0.7.6（适配 DSH 0.2.2-rc.1 + 定时任务归属修复）

- **兼容性复核：DeepSeek Harness `0.2.2-rc.1` 源码全量核对 + 真机接口实测**（`/session-cleaner/api/health`、`/trash/list` 均 200）：`workspaceRegistry` / `sessions` / `agents` / `storageDomain` / `webServer` 服务、投影缓存域、会话日志格式 v4、前端 slot 与 `__ModuleLoader__` 逐项对照，无不适配项
- **修掉 `0.2.2-rc.1` 上「彻底删除不清定时任务」的回归**：宿主把任务的会话归属从顶层 `sessionId` 移到了 `target.sessionId`（顶层字段只留给老数据），原来的过滤条件一条也匹配不到，回收站里该会话的定时任务会显示为空；现在两种写法都认
- **跟随宿主删单条接口的变化**：`0.2.2-rc.1` 移除了 `schedule.delete({sessionId,id})`，只剩 `edit({id, action:"delete"})`；`list()` 也不再支持 `sessionId` 过滤（只做分页）。插件改为优先走 `edit`、分页后在前端过滤，旧宿主上仍回落 `schedule.delete`
- 验证台同步升级为 `0.2.2-rc.1` 的任务形状（`target.sessionId` + 一条老格式行），并新增旧宿主回落用例：**214 项通过 / 0 失败**

### 0.7.5（补齐 macOS 按钮的层叠覆盖）

- **修掉 macOS 上「会话回收站」按钮比原生「新会话」实一档的问题**：0.7.4 让按钮消费产品 token 之后，浅色/深色底色本身已经对齐，但宿主在 macOS 上还给「新会话」叠了一层半透明覆盖（浅色 `#ffffff8c`、悬浮 `#ffffff4d`；深色 `#ffffff26`、悬浮 `#ffffff33`，规则写在 `[data-platform=darwin]` 下）。这层不在 token 里，缺了它 Mac 上的按钮就是"不透明白"，压在侧栏渐变上会明显更亮更实。0.7.5 按宿主的顺序原样补回这 4 条规则
- 侧栏收起态的边框改为只覆盖颜色（`border-color:transparent`，宽度沿用基础的 `.5px`），与宿主 `.kB3qhq_collapsed` 的写法一致，连"macOS 深色 + 收起时仍带 15% 白底"这种层叠细节也与原生相同
- **Windows / Linux 零影响**：新增规则全部挂在 `[data-platform=darwin]` 下，宿主自己的平台判断就是 `document.documentElement.dataset.platform === "darwin"`，非 macOS 上不会命中；Windows 浅色/深色两种主题下已实测与 0.7.4 表现一致

### 0.7.4（侧栏按钮与「新会话」对齐 + rc.5 复核）

- **侧栏底部「会话回收站」按钮跟随产品「新会话」按钮配色**：先去掉按浅/深色硬编码的颜色，改为消费产品 token（`--dsw-alias-button-elevated-fill`、`--dsw-alias-border-l3`、`--dsw-alias-label-primary`、`--dsw-alias-interactive-bg-hover`），再逐项对齐尺寸（`.5px` 发丝线、`radius-md` 12px、38px 高、`floating-hover` 悬停）——任何主题（含 dsh-ocean-theme 浅海/深海）下默认态与悬停态都与原生按钮一致
- 兼容性复核：DeepSeek Harness **0.2.1-rc.5** 源码全量核对 + 真机接口实测（`/session-cleaner/api/health` 与 `/trash/list` 均 200），无不适配项
- 清理：`dsh.client.inject` 去掉 rc.5 已不存在的 `@deepseek-ai/dsh-client-ui-slots`；`lib/client.js` 去掉随之失效的 `scl-themeLight` / `scl-themeDark` 类名；`buildId` 对齐 0.7.4

### 0.7.3（适配 0.2.1-rc.3 + 清理两处死调用）

- 兼容性核对：DeepSeek Harness **0.2.1-rc.3** 全量源码核对（宿主服务、会话日志格式 v4、投影缓存存储域、前端 slot 与 `__ModuleLoader__`），无不适配项，并在该版本上真机验证功能正常
- **删掉两处对 rc.3 已失效的客户端调用**：rc.3 的会话列表快照没有 `current` 字段、`sessions` 服务没有 `clear()`、`workspaces` 服务没有 `refresh()`——三条原是删除后清主视图、刷新侧栏的 best-effort 调用，在 rc.3 上永远静默跳过。删除会话后的主视图清理由宿主的 `session/disposed → api-session/removed` 推送自动完成，无需插件干预；恢复后的侧栏刷新仍走 `sessions.refresh()`（rc.3 上存在且必要）。client 端 `inject` 随之去掉 `workspaces`

### 0.7.2（插件页图标与本地化 + 两处修复）

- **插件页有了自己的图标、标题和描述**：新增 `icon.svg`，以及 `locale/zh.json`、`locale/en.json` 中的 `meta.title` / `meta.description`，DSH 按当前界面语言显示「会话清理 / Session Cleaner」；发行脚本也把图标与语言包一并打进 zip，下载发行包的人同样看得到
- **修复回收站列表响应膨胀**：`/trash/list` 之前会把每条会话的投影缓存原文（`projcacheRow`，可能很大）一起返回，与"只回展示字段"的设计相悖；现在列表不再携带它（恢复/彻底删除仍从 meta 读）
- **修复启动对账回滚的半坏状态**：若进程恰好在"搬了主会话、还没搬子会话"的窗口崩溃，回滚原来只把目录 rename 回去，投影缓存行、侧栏记账、置顶/归档会丢；现在回滚复用恢复逻辑，连这些一起还原
- 验证台加一条断言锁定"列表不携带投影缓存原文"的行为（共 208 项）

### 0.7.1（子会话级联 + 与 0.2.1 对齐）

- **删除父会话时，它的子会话一起处理**：宿主只级联销毁 agent，子会话的日志目录、记账、投影缓存行原来都留着。现在按宿主自己的父子判定（`origin: 'subagent'` + `parentSession`）发现整棵树，移入回收站、恢复、彻底删除都整棵走；子会话目录放在父项的 `.children/` 下，启动对账对"搬了一半"按全有或全无回滚
- **修掉一处编码错位**：会话目录名 mirror 的是宿主的 `encodeSegment()`（安全字符原样、其余 `~XXXX`），之前误抄了项目段的 `projectKey()`（`--…--` 形式）。宿主发的 id 全是安全字符，所以此前无实际影响，但遇到需转义的 id 会找不到目录
- **清掉两处与宿主脱节的代码**：`persistence.resolveLog` 在当前版本已不存在（死路径）；`locate({id})` 必须带 header 的 `cwd` 才能定位项目段，只传 id 会解析到 `_no-cwd`。现在目录发现完全按宿主的路径计算来，不依赖这两个入口
- **去掉指向错误包的 peerDependency**：原来写的是无作用域的 `cordis`（不相关的第三方包），DSH 实际带的是 `@deepseek-ai/cordis`，而插件并未 import 它。留着会让别人安装时可能多装一个包
- 兼容性核对：DeepSeek Harness **0.2.1-rc.2** 全量核对（日志格式 v4、zstd 帧布局、投影缓存域 v7、workspaceRegistry / schedule / storageDomain / webServer 契约、前端 slot 与 `__ModuleLoader__`），无不适配项；并在该版本上做了真机全链路测试（删除→恢复→彻底删除，含子会话级联与全盘残留扫描）
- 验证台扩到 **207 项断言**，新增子会话级联、搬一半崩溃回滚、编码器对齐、投影缓存行三种删除落点等用例

### 0.7.0（深度清理）

- **投影缓存行真的会删了**：以前只有没人调用的 `/delete` 端点会删它，界面上走得到的路径从不删；现在移入回收站时通过宿主存储域删除，并连带清掉宿主的 `<id>.json.bak.*` 备份
- **置顶不再变成悬空引用**：删除时摘掉 `pinnedSessionIds`，恢复时按原次序还原
- **恢复回到侧栏原位置**：记下后继会话作锚点，恢复时用 `insertSessionBefore` 插回原位（`attachSession` 只会前插）
- **恢复会还原归档状态**：删除前是归档的，恢复后回到归档列表，提示文案会说明
- **彻底删除会清掉绑定该会话的定时任务**（进行中 + 已结束的历史行），并删掉空掉的工程目录
- **保留期由"只在启动时清"改为"启动 + 每 6 小时"**，面板显示下次清理时刻
- **崩溃安全与启动对账**：快照先写后搬；启动时双向对账——回滚没搬成的假条目、收编缺快照的孤儿目录、清掉残留临时文件
- **同 id 有多份日志目录时拒绝操作**并列出路径，而不是删一份、留一份却报成功
- **锁统一到按会话 id**：恢复与彻底删除不再可能交错；批量操作先占批量位、再逐条占会话位
- 移除了无人调用的 `POST /delete` 与 `POST /status` 两个端点
- 修正了源码头注释里"运行中的会话一律拒绝删除"的过期描述（实际行为是结束当前回答后删除）

## License

[MIT](LICENSE)
