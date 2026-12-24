# 本地定制分支：Cindy × CC Care

> 读取时机：在 `custom/cc-care-launcher` 分支上做任何事之前——同步上游、解决冲突、
> 改定制代码、打包安装、排查「Claude 订阅任务跑不起来」。
>
> 本文件只存在于本地定制分支，上游没有，同步时不会冲突。根 `AGENTS.md` / `CLAUDE.md`
> 里只有一段指向这里的入口。

## 1. 这个分支是什么

- **目的**：被控端（家里这台 Mac）的 Cindy 把 **Claude 订阅任务**交给 CC Care 独立环境里的
  Claude 运行，使用该环境的账号、出口和保护；控制端（公司电脑）用官方 Cindy 远程操作即可。
- **形态**：`upstream/main`（官方公开源码）＋ 少量带 `本地定制` 标记的提交。
  定制分支推送到个人 fork `Hunter-Ght/cindy`，**不向官方仓库推送、提 PR 或合入上游**。
  上游仓库的 PR 流程、PR 模板、白名单确认门等协作规则对本分支不适用；
  上游的工程与安全规则（凭证不入库、测试真实入口等）照常适用。
- **依赖的另一半**：CC Care 仓库（`~/Documents/cc_care`）提供的约定，见第 4 节。改约定时两边一起改。
- **当前安装**：`/Applications/Cindy.app` 是本分支打的包（版本 `0.0.0`，ad-hoc 签名）。
  官方原版备份在 `~/Cindy-backups/Cindy-0.1.121-official.app`。

## 2. 不变量（改代码、解冲突时都必须守住）

1. **只有订阅会话走 CC Care**（maker-core 里 `nativeCliAuth` 为真的本地会话）。网关 / 供应商 /
   远端 SSH 会话继续用内置 CLI：CC Care 受管启动会清掉所有 `ANTHROPIC_*` 和
   `CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST`，这些会话走进去会静默落到订阅账号上。
2. **无法确认就拒绝，绝不回退内置 CLI**。配置损坏、CC Care 没有运行中的环境、记录指向的
   Guard 已退出，一律让启动失败并说明原因。回退内置 CLI = 绕开 CC Care 的出口与身份保护直连。
3. **不要把 `CLAUDE_CONFIG_DIR` 写进全局 `process.env`**。SDK 会把 `process.env` 合并进所有
   Claude 子进程，网关会话就会带着 CC Care 账号的资料、不经 Guard 联网。配置目录只能按会话注入。
4. **会话在启动那一刻绑定环境**，之后整段会话固定在该环境；跟随模式下切换环境只影响新任务。
5. **继续旧任务前先核对归属**（`assertClaudeTranscriptBelongsToLauncher`），并且必须放在
   转录预检那个吞异常的 best-effort `try` **之外**、在 `clearInvalidResumeSession` 之前。否则
   CLI 找不到转录时上游会把这次继续静默转成新会话 = 另一个账号从头接手任务。
6. **自动更新必须保持关闭**：`apps/desktop/package.json` 的 `version` 保持 `0.0.0`（上游据此
   把源码包视为「无版本包」并停用应用内更新）。改成真实版本号，官方更新会覆盖本定制版。
   不修改 `updateService.ts` / `cindy-updater`。
7. **定制逻辑放在自己的文件里，上游文件只留最小挂接点**，每处挂接都带 `本地定制` 注释，便于
   冲突时识别。新增挂接点必须同步更新第 3 节清单和 `scripts/local/check-cc-care-customization.mjs`。
8. 旧版 CC Care（不写当前环境记录）下，环境跟随模块什么都不做；不要改成「没记录就关任务」。
9. **交给 CC Care 的 `--settings` 里不能有 CC Care 拒绝的键**。CC Care 见到 `apiKeyHelper`、
   `awsAuthRefresh`、`awsCredentialExport` 键（不论值）、受控 `env`（`ANTHROPIC_*`、
   `CLAUDE_CONFIG_DIR` 等）、非 `claudeai` 的 `forceLoginMethod`、环境外的 `autoMemoryDirectory`
   都会拒绝启动，报错只显示为「Claude Code process exited with code 1」。上游的
   `apiKeyHelper: ''` 防线由 `adaptClaudeFlagSettingsForLauncher` 去掉（CC Care 自己检查所有设置层，
   保护不变）。上游往 `flag-settings.ts` 加新键时，按 CC Care `runtime/auth-policy.cjs` 复核。
   2026-11-11 起先在 `buildLocalSettings` 过滤，再走上游 `materializeClaudeFlagSettings` 的内联 / 文件交付，
   不能为了保留过滤而绕开 Windows 长命令行修复；远端仍用未过滤的 `buildSettings`。
10. **未指定来源的 Anthropic 模型任务也走 CC Care**。上游对 `providerId: null` 的任务是「有 Cindy
   网关 key 就走网关」，新任务第一条消息常处在这种状态，会用内置 CLI 经 Cindy 网关发出，
   绕开 CC Care（2026-11-01 实测：网关只放行 Sonnet，选 Opus 报「当前上游账号无权访问此模型」，
   改模型触发重建并绑定 `anthropic` 后才走 CC Care）。`auth-adapters.ts` 的
   `claudeSubscriptionLauncherClaimsModel` 让这类会话在 `getState` / `getAuthEnv` 两处都按订阅
   会话处理，两处必须同序。非 Anthropic 模型、未传模型的调用方（host 直连兜底）不受影响；
   用户显式选 Cindy AI 供应商（`gateway-key`）也不受影响。
11. **Claude 账号只来自 CC Care 环境：每个环境 = 一个 Claude 单独供应商**（2026-11-14，对接上游
   「选账号就是选供应商」，详见第 9 节）。不变的底线：Cindy 不自己登录 Claude 账号（添加 / 登录 / 移出 /
   新建 / 删除供应商一律 `SUBSCRIPTION_MANAGED_BY_CC_CARE`），不调度不经 CC Care 的目录
   （`~/.claude-cindy-*` 从账号池里隐藏，数据保留）；任务绑定的环境账号只能由该环境的 `bin/claude`
   启动，目录不属于任何环境时启动程序返回不可用，绝不落到当前环境 = 换了账号。命令门禁按已解析的
   供应商类型判断，不只匹配内置 `anthropic`。Codex 账号池不受影响。

## 3. 挂接点清单

| 文件 | 挂接内容 |
| --- | --- |
| `packages/maker-core/src/agents/claude-code/subscription-launcher.ts` | **自有**：启动程序登记、会话→环境 label、配置目录候选、旧任务归属核对 |
| `packages/maker-core/src/agents/claude-code/index.ts` | 订阅会话与模型探测换启动程序、注入 `CLAUDE_CONFIG_DIR` 与启动程序 env、记录会话 label、resume 前归属核对、本地 `--settings` 去掉 `apiKeyHelper` |
| `packages/maker-core/src/agents/claude-code/claude-projects-fs.ts` | `resolveClaudeProjectsRoot` 优先启动程序目录 |
| `packages/maker-core/src/agents/claude-code/fork-jsonl-repair.ts` | 未指定根时在所有配置目录里找转录 |
| `packages/maker-core/src/agents/index.ts` | 导出上述 API |
| `apps/desktop/src/main/maker-host/claude-subscription-launcher.ts` | **自有**：读配置（固定 / `@active` / 自定义）、解析 CC Care 环境、失败即拒绝 |
| `apps/desktop/src/main/maker-host/claude-subscription-env-follow.ts` | **自有**：环境切换后释放旧环境空闲任务、刷新登录态与模型 |
| `apps/desktop/src/main/maker-host/claude-native-cli.desktop.ts` + `claude-native-cli.ts` | 桌面装配注入 `subscriptionLauncher` 端口；登录 / 登录态 / 用量用启动程序，不下发代理桥；带上启动程序 env，不下发额外账号的 `CLAUDE_CONFIG_DIR`；共用主体不依赖 Electron |
| `apps/desktop/src/main/subscription-accounts/ccCare.ts`（新文件）+ `store.ts` 两处 / `runtime.ts` 两处 | 环境账号（固定 ID）与单独供应商同步；账号池只留默认账号与环境账号；环境账号目录 = 环境配置目录；拒绝添加 / 登录 / 移出；账号视图带 `ccCare` |
| `createDesktopProviderService.ts`（加载目录时）/ `maker-host/index.ts`（环境列表变化时）各一处 | 调 `syncCcCareClaudeProviders` |
| maker-core `subscription-launcher.ts` 的 `setClaudeSubscriptionLauncherForConfigDir` + `claude-code/index.ts` 两处 | 会话 / 模型探测按绑定账号目录取该环境的启动程序 |
| `apps/desktop/src/renderer/components/settings/CcCareClaudeAccounts.tsx`（新文件，只放说明文案）+ `SubscriptionAccountsSection.tsx` 四处 / `SubscriptionSignInChoices.tsx` 一处 | 沿用上游账号区，只隐藏添加 / 登录 / 重新登录 / 移出并加一行说明；向导隐藏「登录另一个账号」（文案在新文件内，不改多语言文件） |
| `apps/desktop/src/main/maker-host/index.ts` | `getMaker` 里登记启动程序、启动 / 停止环境跟随 |
| `apps/desktop/src/main/maker-host/auth-adapters.ts` | 未指定来源的 Anthropic 模型按订阅会话处理，不退回 Cindy 网关（`getState` + `getAuthEnv`） |
| `apps/desktop/src/main/maker-orchestration/claudeTranscriptAnchors.ts` | 转录目录候选加入启动程序目录 |
| `apps/desktop/src/main/session-import/sources/claude.ts` | 导入本机会话：列表扫启动程序目录 + 默认目录，导入副本写进启动程序目录 |
| `apps/desktop/src/main/skillhub/usageIndexer.ts` | 技能用量统计加入启动程序目录 |
| `apps/desktop/src/main/maker-ipc/register.ts` | `runtimeConfigDir` 用启动程序目录 |
| 测试 | `claudeSubscriptionLauncher.test.ts`、`claudeSubscriptionEnvFollow.test.ts`、maker-core `__tests__/subscription-launcher.test.ts`；`claudeNativeCli.test.ts` 与 `claudeTranscriptRelocation.test.ts` 的 mock 补了定制导出；`claudeAuthAdapterOAuthEnv.test.ts` 覆盖未指定来源走 CC Care |

已知未覆盖：SkillHub 装到 `~/.claude/skills` 的技能 CC Care 环境看不到；「重置记忆」只清
`~/.claude`；动态 workflow 的逐 agent 进度树（`workflow-progress/reader.ts`）只读 `~/.claude`，
读不到时回退为 workflow 级卡片；CC Care paranoid 模式下启动时读不到订阅余量（任务跑过后由
`rate_limit_event` 补上；CC Care 环境允许「用量查询等请求」即 `nonessentialTraffic: "allowed"` 后可直接读到，
Cindy 侧无需改动）。

## 4. 与 CC Care 的约定

**默认装上即用**：没有配置文件时，本机存在 `~/.cac/envs`（装了 CC Care）就等同 `@active`，否则保持
上游行为（启动时判断一次；先装 Cindy 后装 CC Care 需重启 Cindy）。

可选配置文件 `~/Library/Application Support/CindyGlobal/claude-subscription-launcher.json` 覆盖默认：

- `{ "ccCareEnv": "@active" }`：跟随 CC Care 当前环境（与默认相同）。
- `{ "ccCareEnv": "work" }`：固定某个环境。`{ "enabled": false }`：即使装了 CC Care 也恢复上游行为。
- 修改后重启 Cindy 生效。

**多个环境同时运行（CC Care 0.36.11 / 核心 preview.75 起）**：使用内置专用代理的独立环境可以同时
启动；每个 Guard 另写 `~/.cac/active-environments/<env>.json`（schema 1），旧的
`active-environment.json` 指向最近启动的那个、它停掉后转给仍在运行的另一个。Cindy 的
`readCcCareRunningEnvironments` 读这两处：只关闭**已停止**环境的空闲任务。旧版 CC Care 没有该目录，
退回只看旧记录（同一时间一个环境）。真正的准入仍由环境启动入口负责。

## 4.1 分发到其它 Mac

打包后（第 6 节）用 `hdiutil create -volname "Cindy (CC Care 定制)" -srcfolder <含 Cindy.app 与
/Applications 链接的目录> -fs APFS -format UDZO <out>.dmg` 生成 DMG（Agent 沙箱里可以执行）。包只有
ad-hoc 签名、未公证，目标机安装后需 `xattr -dr com.apple.quarantine /Applications/Cindy.app`。
目标机须先装好 CC Care（含当前环境记录的版本）并启动一个环境的后台保护。

CC Care 侧（`~/Documents/cc_care`，正本见其 `AGENTS.md`「Local host integration」一节）：

- 代码已合入 cc_care 的 `main`（合并提交 `98e12ef`，2026-11-01 已推送到 `Hunter-Ght/cc_care` 并安装）。

- `~/.cac/active-environment.json`（0600，schema 1）由当前环境的 `guard serve` 写入、关闭时删除；
  `cac env active` 可查看。Cindy 只把它当提示，真正的准入仍由环境启动入口负责。
- 环境启动入口 `~/.cac/envs/<env>/bin/claude`，配置目录取 `envs/<env>/managed.json` 的 `configDir`，
  显示名取 `envs/<env>/environment.json` 的 `label`。
- Cindy 启动时带 `CAC_CLIENT=Cindy`，CC Care 在「无法切换」的提示里据此说明是 Cindy 的任务。

## 5. 同步上游流程

### 远端与推送约定

- `origin`：`https://github.com/Hunter-Ght/cindy.git`，保存自己的定制分支。
- `upstream`：`https://github.com/makecindy/cindy.git`，只用于读取官方更新。
- `custom/cc-care-launcher` 跟踪 `origin/custom/cc-care-launcher`；本仓默认推送远端为 `origin`。
- 提交并完成对应验证后，用 `git push` 更新个人 fork；不要用 `--force` 覆盖远端历史。
- 已推送分支同步上游优先使用 `git merge upstream/main`，保留远端历史。`git rebase upstream/main`
  仅用于尚未发布的提交；需要改写已发布历史时，须先获得用户明确授权，再用 `--force-with-lease`。
- 2026-11-01 起按用户决定改为个人 fork 保存；“本地定制”仍表示不合入官方仓库。

前提：工作区干净；先读本文件和上游新版 `AGENTS.md` 的变化。

```bash
cd ~/Documents/cindy
git fetch upstream
git tag backup/cc-care-$(date +%Y%m%d-%H%M) custom/cc-care-launcher   # 回滚点
git log --oneline upstream/main..custom/cc-care-launcher                   # 确认只有定制提交
git config rerere.enabled true                                            # 重复冲突自动复用解法
git merge upstream/main                                             # 已发布分支保留历史
```

- **解冲突**：按第 2 节不变量和第 3 节清单**按语义重做挂接**，不要机械地保留旧代码。上游把
  被挂接的函数改名 / 拆分 / 移动时，把挂接点跟过去，并更新清单与检查脚本。
  `AGENTS.md` / `CLAUDE.md` 冲突时保留上游全部内容，再把本地入口段落加回去。
- 解不了或拿不准：合并用 `git merge --abort`，rebase 用 `git rebase --abort`，把冲突点和不确定之处告诉用户，不要硬合。
- 新增依赖或换 worktree 时按上游 `docs/dev-rules/environment-setup.md` 重新 `pnpm install`。

同步后必须验证（全部在本仓根目录）：

```bash
node scripts/local/check-cc-care-customization.mjs      # 挂接点、版本号、新增绕行入口
(cd packages/maker-core && pnpm exec tsc --noEmit)
pnpm --filter desktop run typecheck
pnpm test:unit:related
```

- `check-cc-care-customization.mjs` 报「新增调用点」时，逐个判断它是否会让订阅会话绕开启动程序，
  需要就补挂接并把它加进脚本的已知清单。
- 单测失败要和**未改动的 `upstream/main`** 对比（`git stash` 或临时 worktree）后才能判定为既有故障。
  截至 2026-11-01 已知既有失败：`askpass.native.test.ts`、`BillingPage.test.tsx`、
  `llamaCppDownloads.test.ts`；`botAutonomySettings.test.tsx` 在整仓并行下偶发失败；整仓运行
  偶发 vitest 进程 SIGSEGV，重跑即可。
- 2026-11-14 起已知且与定制本身有关：`hostClaudeAuthAdapterParity.test.ts`（Node Host 没有 CC Care 启动程序，
  与桌面端在「未指定来源的 Anthropic 模型」上判定不同，见不变量 10）。
- 2026-12-24 同步上游 `68b0d933d4` 时记录：`hostDesktopSourceContracts.guard.test.ts` 的两条（register.ts 里
  `/learn` 配置目录多了 `getClaudeSubscriptionLauncher()?.configDir`；启动程序的两个 setter 不在 Host 清单里）
  同样因为 Host 没有 CC Care 启动程序，属定制本身，不改。上游自身的类型错误：`agentNetSharing.test.ts`
  重复导入、`project-business.test.ts` 缺字段，与定制无关。`hostPiPackagesParity`、`codexExecFunctionAdapter.e2e`
  在本机失败，未触及定制文件，按环境 / 上游问题处理。
- 检查数据库迁移：对比 `apps/desktop/drizzle` 与当前安装版 `/Applications/Cindy.app/Contents/Resources/drizzle`。
  有新增迁移时，安装后数据库会升级，旧版 App 可能无法再打开这份数据——安装前必须先备份数据库，
  并告诉用户。
- 提交：`git commit -s`，提交信息以 `feat(local):` / `fix(local):` 开头并写明是本地定制。

### 2026-11-11 同步适配

- 上游 `a6c2ff5535`；合并前回滚点 `backup/cc-care-20261111-before-upstream-sync`。
- 上游把 CLI 逻辑拆为共用工厂与桌面装配，CC Care 经可选 `subscriptionLauncher` 端口注入；
  配置目录读取改用两种启动器已有的 `getUserDataDir`，路径不变，不引入 Electron 依赖。
- 保留账号池的旧供应商迁移、任务绑定查询和设置页目录入口；Claude 仍由 CC Care 管理。
- Codex 的旧 `openai` 与当前 `cindy_openai` 兼容由上游原生恢复 / 结构化拒绝后的历史分叉处理。
  隔离原生回归见 `provider-compatibility.integration.test.ts`，使用临时旧身份历史与本地假模型，
  不读取真实账号；本机 Codex 0.166.0 原生回归通过（20.24 秒，含跨供应商与压缩场景），
  最终用户旧任务仍需在重新打包安装后验证。
- 验证：29 项挂接自检、maker-core / Desktop / Node Host 类型检查、152 项桌面定向测试、1054 项核心定向测试
  （11 项原有跳过）、185 项 Host 测试、文档与 test-hygiene 检查通过。订阅账号设置页默认场景
  Light / Dark 检查与截图目检通过；CC Care 专属卡片未做实机目检。
- `pnpm test:unit:related` 因锁文件与测试配置变化扩大为全量，在脚本阶段 732 通过、1 失败、
  2 跳过后停止：`restart-desktop-remote.test.mjs` 的 `whoami attributes a shared personal shell`
  在未改动的 `upstream/main` 临时副本上同样返回空进程列表，已确认是上游现有失败。
  未以此修改或跳过原测试；后续全量 workspace 单测未执行。
- 与本机已安装包相比，数据库 SQL migration 和 journal 内容无差异；本次未安装、未修改用户数据。

### 2026-11-13 同步适配

- 上游 `ec4b515bd7`；合并前回滚点 `backup/cc-care-20261113-071421`。
- 订阅账号设置保留上游 Codex 重置额度入口，同时继续使用 CC Care Claude 账号卡；
  账号池测试保留上游模型缓存读取与选路 mock，并保留 CC Care 的本机环境隔离。
- 29 项定制自检、桌面定向测试 339 项、账号设置测试 17 项、核心定向测试 17 项、
  Host 测试 282 项、设备连接测试 1287 项、中转测试 50 项和加入／重连互通验证通过。
- maker-core、Desktop 与 Host 类型检查通过；Host 首次默认 4 GB 堆不足，使用与 Desktop 相同的
  12 GB 检查配额重试通过。文档检查通过。
- 订阅账号默认场景 Light / Dark 的 UI 检查与总览目检通过；未验证真实账号登录，
  该场景未覆盖 CC Care 专属卡片。未执行整仓单测。
- 与本机已安装包相比新增 SQL migration `0149_damp_wind_dancer.sql`，旧 SQL 无变化；
  安装前需退出 App 并备份正式数据，不能用开发实例先升级正式数据库。

### 再次同步至 `0bd0aa2c0d`

- 相对上次上游 `ec4b515bd7` 新增 205 条提交（126 条非合并提交、32 条主线记录），涉及 652 个文件。
  回滚点 `backup/cc-care-20261113-211613`；本次只同步源码，不打包或安装。
- 保留上游独立订阅供应商、账号归属与向导快捷入口规则；CC Care 的命令与视图按 Claude 类型
  判断，覆盖独立供应商，Codex 维持上游行为。回归沿用 `ccCare.test.ts` 的生产命令入口。
- 依赖按上游升级到 pnpm 11.28.9，冻结锁文件安装完成。29 项定制自检、核心 17 项、桌面主进程
  364 项、账号设置 18 项、登录向导 43 项、Host 444 项通过；核心、Desktop 与 Host 类型检查通过。
- 设备连接 1287 项、中转 50 项、互通 1 项以及 Agent-Net 中转 56 项均覆盖；接收容量 1 项、
  Agent-Net 附件 2 项在首轮失败后单独重跑通过，未修改超时或断言。未运行整仓测试。
- 账号设置默认场景 Light / Dark 检查及总览目检通过；未实测真实登录、CC Care 专属卡片与跨机界面。
  文档与 test-hygiene 检查通过，本次上游无新增数据库迁移。

### 2026-11-26 同步至 `2598f73d25`

- 相对上次合并新增 834 条非合并提交、2717 个文件；回滚点 `backup/cc-care-20261126-0124-before-upstream-sync`。
  依赖与锁文件无变化，无需重新安装。
- 冲突 4 处，均按语义保留两边：`claude-native-cli.ts` 的 `runCli` 同时接收上游 `cloudLogin` 与定制 `configDir`；
  `store.ts` 的 `readPool` 用上游 `invalidateIfChanged(60_000)` 后仍走 `filterCcCarePool`；`runtime.ts` 账号视图
  保留上游 OpenAI API Key 成员，再交给 `applyCcCarePoolView`；设置页账号菜单沿用上游 `!account.apiKey` 分组，
  CC Care 下继续隐藏「登录 / 重新登录」与「移出」（及其分隔线）。
- `ccCare.test.ts` 补上游新增的 `apiKeyMembers.js` 空内存替身（否则会读真实账号目录）。
- 定制自检脚本 `git ls-files` 输出超过 1 MB 默认缓冲（ENOBUFS），`maxBuffer` 调到 64 MB，检查逻辑不变。
- 新增数据库迁移 `0162_schedule_mr_observation`（本机安装版到 0161）：安装前需退出 App 并备份数据。

## 6. 打包与安装流程

**打包必须由用户在系统 Terminal.app 里执行**（不要用 CC Care 打开的终端）：Agent 的 shell 运行在
CC Care 沙箱里，SwiftPM 自带的沙箱无法嵌套；不要尝试关闭 SwiftPM 沙箱绕过。

**默认只给用户这一条命令**（2026-12-02 起）：

```bash
bash ~/Documents/cindy/scripts/local/build-mac-dmg.sh
```

它依次：检查分支与工作区、跑定制自检、`pnpm install --frozen-lockfile`、把上一次的产物移到
`out/previous/`、打包（`pipefail`，完整日志在 `out/package-<时间>.log`）、核对
`cindy-source.json` 的提交等于 HEAD、整包 ad-hoc 签名并校验、生成 DMG 与 `.sha256`。任何一步失败
立即退出，不会签名或打包旧产物。在 Cindy / Claude 会话的终端里运行会直接拒绝。

2026-12-02 事故：曾给用户 `pnpm run package 2>&1 | tail -30` 再跑补签。打包失败被管道吞掉
（退出码是 `tail` 的），补签脚本把 11-26 的旧包重签，看起来一切正常。**不要再给用户带
`| tail` 的打包命令，也不要把打包和补签拆成两步给。**

手动分步（仅排查时用）：

```bash
cd ~/Documents/cindy/apps/desktop
export PATH=~/.local/opt/node/bin:~/.local/bin:$PATH
export CINDY_AUTH_REGION=global SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
pnpm run package
cd ~/Documents/cindy && node scripts/local/adhoc-sign-mac.mjs   # 必须:整包 ad-hoc 签名
```

`pnpm run package` 不做 macOS 整包签名，产物只剩 Electron 自带的链接器签名（标识 `Electron`、
`codesign --verify --strict` 失败）。不补签的话，系统设置里打开屏幕录制 / 辅助功能权限，Cindy
仍然认不到（远程桌面开不了）。补签后 ad-hoc 签名按内容计算，每次重打包都要重新授权：先
`tccutil reset ScreenCapture com.xd.cindy`、`tccutil reset Accessibility com.xd.cindy`，再在系统设置里重新打开。

`SDKROOT` 原因：本机只有 Command Line Tools，macOS 27 SDK 的 SwiftUI `@State` 宏插件只随完整
Xcode 提供；26.5 SDK 可以编译。装了完整 Xcode 后可去掉。

用户打包完成后，Agent 负责：

1. 核对 `out/Cindy-darwin-arm64/Cindy.app`：`codesign -dv` 的 `Identifier=com.xd.cindy` 且
   `codesign --verify --deep --strict` 通过（否则先跑补签脚本）；`CFBundleIdentifier` 为 `com.xd.cindy`、版本 `0.0.0`、
   `Contents/Resources/cindy-source.json` 的 commit 等于分支 HEAD、`app.asar` 含
   `claude-subscription-launcher.json`。
2. 确认 Cindy 未运行（`pgrep -x Cindy`、数据库无进程占用），再备份数据库与设置文件到
   `~/Cindy-backups/CindyGlobal-data-<时间>/`。
3. 旧 App 移到废纸篓（不要直接删除），`ditto` 安装新包，`open` 启动。
4. 查 `~/Library/Application Support/CindyGlobal/logs/main-<日期>.log`：应有
   `claude subscription launcher active`（`ready: true`）、`cc care active environment`、
   `Versionless build … in-app update disabled`。
5. 提醒用户：签名每次都变，首次启动可能要重新允许钥匙串与系统权限。

回滚：退出 Cindy，把 `~/Cindy-backups/` 里的 App（或废纸篓里的上一版）放回 `/Applications`，
必要时用对应时间的数据库备份。

## 7. 本机环境备忘

- Node 22、pnpm（corepack）、git-lfs 装在 `~/.local`（`~/.local/opt/node/bin`、`~/.local/bin`），
  默认 PATH 里没有，命令前需 `export PATH=...`。
- Agent 的 shell 继承了 CC Care 环境变量（`HTTPS_PROXY` 指向 Guard、`NODE_OPTIONS`、
  `CLAUDE_CONFIG_DIR` 等）。下载依赖、跑测试前先 `unset HTTPS_PROXY https_proxy HTTP_PROXY
  http_proxy ALL_PROXY all_proxy NODE_OPTIONS CLAUDE_CONFIG_DIR CLAUDECODE`，避免开发流量走
  Claude 专用出口、测试被外层会话污染。
- CC Care 修改后要重建 `CC Care.app`、重新准备保护才会生效（见 cc_care 仓库文档）；其环境会话类
  测试在 Agent 沙箱里无法运行，需用户在自己的终端跑 `npm test`。

## 8. 排查「Claude 订阅任务跑不起来」

- 界面 / 远端只显示 `Claude Code process exited with code 1` 时，真正原因在 CC Care 的输出里：
  `grep 'claude-code/stderr' ~/Library/Application\ Support/CindyGlobal/logs/main-$(date +%Y-%m-%d).log`，
  找 `CAC:` 开头的行。常见：
  - 「Claude 设置包含独立的认证方式或账号限制」→ `--settings` 或某个设置文件里有 `apiKeyHelper` 等键（不变量 9）。
  - 「Guard has no fresh validated route」→ CC Care 后台没启动或出口未通过检查，到 CC Care 里处理。
  - 「请先退出环境…再使用另一环境」→ 另一个环境还在用。
  - 路径里带 `claude-subscription-launcher-unavailable` → 配置无效或 CC Care 没有运行中的环境。
- 复现方式：用仓库里的 Agent SDK（`node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs`）以
  `pathToClaudeCodeExecutable: ~/.cac/envs/<env>/bin/claude` 起一个最小 `query`，带上与 Cindy 相同的
  `settings`，先清掉外层会话的 env（见第 7 节）。只用 `-p` 直接调启动程序**不会**带 `--settings`，
  测不出这类问题（2026-11-01 就因此漏测）。
- 日志里 `cc care active environment { … to: null }`、看不到 Claude 套餐 → `~/.cac/active-environment.json`
  不存在：多半是后台 Guard 跑的是旧版 CC Care。Guard 运行的是 `~/.cac/releases/<版本>/` 快照
  （见 `~/Library/LaunchAgents/local.cac.guard.<env>.plist`），只更新源码或替换 App 不会切换；
  写记录要求快照 ≥ `98e12ef`（`preview.57` 之后的构建）。在 CC Care 里停止保护 → 重新准备并部署 →
  启动即可，Cindy 无需重启（2026-11-01 另一台 Mac 跑 `preview.55` 即此原因）。

## 9. Claude 多账号联动：CC Care 环境 = Claude 单独供应商

2026-11-14 用户决定（取代 11-08 的「暂缓」）：上游 11-13 起「选账号就是选供应商」、改选同类另一个
供应商时交接上下文；CC Care 0.36.11 起独立环境可以同时运行。两边接上：

- **映射**：每个可用环境（有 `managed.json` 与 `bin/claude`，残留目录不算）在 Anthropic 账号池里有一个
  账号，ID 为 `cindy-<owner 前缀>-<由环境名推导的 UUID 形式>`（符合上游格式，旧客户端不会丢弃），
  并放进自己的单独供应商「Claude · <环境显示名>」（`anthropic-sub-<8 位>`）。只增不删：环境删掉后
  账号与供应商留着，绑定它的任务启动时由启动程序明确报错。
- **内置 Claude 供应商**：默认账号继续跟随 CC Care 当前环境（旧任务、未指定供应商的任务照旧）。
- **启动**：任务绑定账号 → 账号目录 → `ccCareLauncherForConfigDir` 找到环境 → 用该环境的 `bin/claude`。
  登录态 / 额度读取同样按目录走（`getClaudeSubscriptionLauncherFor`）。
- **换账号**：在任务里改选另一个环境的供应商 = 上游的主动换账号，下一次发送交接上下文（不复制原生
  转录，但对话内容会交给新账号，两个账号会产生关联）。默认不把环境合进同一个供应商，因此不会自动换号；
  用户自己合并后才按上游规则在供应商内换号。
- **用户能做的**：合并 / 移动 / 拿出、暂停、并发上限、权重照上游；添加 / 登录 / 移出 / 删除供应商在 CC Care 里做。
- **2026-11-17 同步上游后**：上游让默认账号也能移动 / 移出（要求内置连接已授权，`defaultAccountBound`）。设置页因此对所有账号开放「移动」，CC Care 下所有账号都隐藏「移出」（命令入口照旧拒绝 `remove`）；`SubscriptionAccountsSection.tsx` 的两处挂接按这个语义保留。
- 未验证：真实两个环境同时运行、两个真实账号之间的交接（本机目前只有 `work` 一个环境）。

### 2026-12-24 保留旧版 Claude 模型

- 问题：Cindy 的 Claude 模型列表照搬 Claude Code `/model` 菜单（`model-discovery/anthropic.ts` 与账号池
  `readSubscriptionPoolClaudeModels`），菜单每个系列只列当前版本；新版本（如 Opus 5.6）上架后旧版本
  （Opus 5.5）从列表与智能路由里消失，但它仍可用型号 ID 启动。与 CC Care 无关，是上游行为。
- 做法：`maker-host/model-discovery/retainedClaudeModels.ts` 按供应商记住见过的 Claude 模型，存在
  `<userData>/model-discovery/cc-care-retained-claude-models.json`；菜单里不再出现时追加在当前模型之后，
  说明前缀「旧版 · 」，状态仍为 active（上游 `deprecated` 会默认停用）。当前列表为空（未连接）时不追加。
  只在两个读取出口挂接：`runtime.ts` 的 `readSubscriptionPoolClaudeModels` 返回处、`active-catalog.ts`
  无账号池时的 `anthropicModels`；不改上游探测结果、磁盘缓存与「列表骤减」保护。
- 真下线的旧模型：用设置页「停用模型」隐藏（路由只看停用开关）。要彻底忘掉，删上面那个 JSON 文件后重启。
- 测试环境（`VITEST=true`）默认关闭，免得改上游测试文件；本定制测试 `__tests__/retainedClaudeModels.test.ts` 打开。
- 上游以后自带同类功能时删除本定制与自检里的 3 个挂接点。
