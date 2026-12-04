# dsh-mattpocock-skills

[English](README.md) | 中文

[Matt Pocock 的工程技能集](https://github.com/mattpocock/skills)——拷问式访谈（grilling）、spec/工单流、TDD、代码评审、领域建模——面向 [DeepSeek Harness (dsh)](https://github.com/deepseek-harness) 的适配版。27 个技能，一次安装，所有 dsh 会话可用。

技能正文已按 dsh 的工具面（`skill`、`subagent`、会话命令）改写而非照搬 Claude Code；每个技能保留上游的描述，名称前统一加 `dsh-` 前缀（`dsh-ask-matt`、`dsh-tdd` 等），因此可与官方技能包共存而不重名。上游钉定 commit 与逐技能适配日志见 [PROVENANCE.md](PROVENANCE.md)。

## 安装

**前置条件**：`dsh` CLI。全局装一次，之后按下面写的 `dsh …` 使用：

```sh
npm install -g @deepseek-ai/dsh
```

或者给每条命令加 `npx -y @deepseek-ai/dsh` 前缀——免安装，但首次运行要下载整个 CLI，较慢。

### 方式 1 —— `dsh plugin` 一行命令（推荐）

```sh
dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills
# 没装全局 dsh？用 npx 跑同一条命令：
npx -y @deepseek-ai/dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills
```

这是向 profile 内做一次 pnpm 安装并激活配置层；用 `dsh --profile web --dump-config` 验证（会出现 `# == dsh-mattpocock-skills` 层），然后在该 profile 上开启会话。

不带 ref 的 `github:` 写法解析的是仓库**默认分支**，重新安装可能拿到更新的提交。要可复现安装就钉住发布：`dsh plugin --profile web add github:little3tar/dsh-mattpocock-skills#v0.4.1`（或写 commit sha）。

> **本包未发布到 npm。** 请按上面的 git 形式安装。裸包名 `dsh-mattpocock-skills` 指向 npm 上另一个无关的包，不要用它。

技能随包携带（以 custom skill root 的形式挂在 rank 300），无需其他配置。

### 方式 2 —— 投递到技能根目录（不经 bundle，全部 profile 生效）

```sh
git clone https://github.com/little3tar/dsh-mattpocock-skills
cd dsh-mattpocock-skills
bash scripts/install.sh            # macOS / Linux / Git Bash → $DSH_HOME/skills（~/.dsh/skills）
# Windows PowerShell：
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

参数：`--user-agents`（改装到 `~/.agents/skills`，与其他 Agent-Skills harness 共享）、`--project <目录>`（仅该项目，`<目录>/.dsh/skills`）、`--uninstall`、`--list`。新会话即时生效——dsh 监听技能根目录。

rank 只在**同一层内**生效，不跨层：bundle 挂在 **rank 300**（custom skill root），用户级根是 400/500，项目级根是 100/200，但技能注册表按作用域分层且**后层覆盖前层**，因此最近的作用域胜过全局层，与 rank 无关。仓库插件形态装在**全局层**，而 web profile 里由 preset 挂载自己的 filesystem provider（默认根开启），所以 `~/.dsh/skills` 中的同名技能**会压过本 bundle**，而不是相反。请只用一个通道：若装 bundle，先删掉同名目录副本，否则目录副本会一直悄悄胜出。

### 方式 3 —— 直接对你的 agent 说

对任意 dsh 会话说：

> 从 GitHub 安装 dsh-mattpocock-skills。

agent 会读本仓库的 [AGENTS.md](AGENTS.md) 并完成安装（clone + `scripts/install.sh`，或按你的偏好走 `dsh plugin add`）。

### 进阶 —— 挂载克隆目录而不复制

向 `$DSH_HOME/cordis.patch.yml` 添加（patch 会整体替换该行 config，需要的字段要一并重述）：

```yaml
- id: skill-filesystem
  config:
    customSkillDirs: ["<本克隆的绝对路径>/skills"]
```

或为 web profile 制作携带技能的 preset：把本仓库 `skills/` 复制进你的 preset 目录，并在该 preset 的 `skill-filesystem` 行配置 `customSkillDirs: [!!js "process.getBuiltinModule('node:url').fileURLToPath(new URL('skills/', baseUrl))"]`——`baseUrl` 即 preset 自身目录。

## 27 个技能

**流程类（用户调用——输入 `/名称`）**

| 技能 | 用途 |
|---|---|
| `dsh-ask-matt` | 路由器：当前场景该用哪个技能/流程 |
| `dsh-grill-me` / `dsh-grill-with-docs` | 拷问式访谈打磨计划；带文档版会沉淀 GLOSSARY.md + ADR |
| `dsh-to-spec` / `dsh-to-tickets` | 把对话综合成 spec / 带阻塞边的 tracer-bullet 工单 |
| `dsh-implement` | 按 spec/工单实现，驱动 TDD，收尾代码评审 |
| `dsh-implement-spec` | 一次跑完整个 spec：工单当任务图，实现型 subagent 并行吃 frontier，统一落在集成分支 |
| `dsh-pr` | 撰写 PR 正文（模板改编自 Dex Horthy 的 `show-me` 技能） |
| `dsh-retro` | 对一次编码会话做复盘，提出环境改进 |
| `dsh-triage` | 用状态机处理 issue 与外部 PR |
| `dsh-wayfinder` | 把庞大模糊的工作规划成 tracker 上的决策工单地图 |
| `dsh-improve-codebase-architecture` | 扫描深化机会、出 HTML 报告、拷问所选项 |
| `dsh-handoff` | 把当前会话压缩成交接文档 |
| `dsh-teach` | 多会话教学工作区 |
| `dsh-to-questionnaire` | 把无法独自回答的决策变成给他人的问卷 |
| `dsh-wait-what` | 用平实语言重新解释上一条消息 |
| `dsh-setup-matt-pocock-skills` | 每仓库一次的初始化：issue tracker、triage 标签、文档布局——先跑这个 |

**纪律类（模型调用——agent 自行取用，也可点名请求）**

`dsh-grilling`、`dsh-tdd`、`dsh-code-review`、`dsh-domain-modeling`、`dsh-codebase-design`、`dsh-prototype`、`dsh-research`、`dsh-diagnosing-bugs`、`dsh-wizard`、`dsh-writing-for-agents`。

在仓库里先跑一次 `/dsh-setup-matt-pocock-skills`，之后从 `/dsh-ask-matt` 开始。

> 上游在 v1.2.3 之后移除了 `resolving-merge-conflicts`，因此本技能包不再包含它。

## 开发

```sh
npm test                         # 适配规则单元测试
node scripts/verify-skills.mjs   # 校验 frontmatter 契约与适配状态
```

## 从上游同步

```sh
node scripts/sync-upstream.mjs --to <sha|HEAD>   # 按上游重新生成 skills/
npm run check:reproducible                       # 校验技能包可复现
```

技能包是上游的纯函数：每个 promoted 技能文件都从目标提交读出、套用脚本里的适配规则后写出。没有 merge base，
也没有三路合并，所以同步不会产生冲突。两道门禁保证它不跑偏：

- `node scripts/verify-skills.mjs` —— dsh frontmatter 契约，以及适配本应清掉的 Claude Code 残留。
- `node scripts/sync-upstream.mjs --check` —— 已提交的 `skills/` 恰等于"上游固定提交 + 规则"的产物，且每条规则
  仍然命中；任何内容漂移、文件或技能缺多、或上游改写导致的失效规则，都以非 0 退出。

`--dry-run` 只打印同一份报告不写盘；`--prune` 会一并删除上游已不再 promoted 的技能目录。规则本身写在脚本里，
每条规则的由来见 [PROVENANCE.md](PROVENANCE.md)。

上游也有自动巡检：`.github/workflows/upstream-watch.yml` 每天运行
`scripts/upstream-watch.mjs`；若 **promoted** 技能有变化且同步、测试与 `--check` 全部干净，就开一个 PR；
若某条规则不再命中（也就是需要人判断的情况），则改为开 issue。发版（PROVENANCE 记录、版本号、打 tag、部署）
仍是手动步骤。

## 许可证

MIT——原始技能作者 [Matt Pocock](https://github.com/mattpocock/skills)；本仓库的适配改动遵循同一许可证，见 [LICENSE](LICENSE)。
