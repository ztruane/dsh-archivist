<div align="center">

<p><img src="icon.svg" alt="Archivist logo" width="72" height="72"></p>

<h1>Archivist</h1>

<p><strong>Durable, Markdown-first memory for DeepSeek Harness.</strong></p>

<p><code>dsh-archivist</code> · workspace-scoped · no vector database · memory-driven compaction</p>

<p>
<a href="#快速开始">快速开始</a> ·
<a href="#核心特性">核心特性</a> ·
<a href="#它如何工作">它如何工作</a> ·
<a href="#命令与工具">命令与工具</a> ·
<a href="#文档">文档</a>
</p>

<p>
<a href="https://github.com/ztruane/dsh-archivist/actions/workflows/ci.yml"><img src="https://github.com/ztruane/dsh-archivist/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License: MIT"></a>
<a href="#兼容性"><img src="https://img.shields.io/badge/dsh-0.1.x%20%7C%200.2.x-4f46e5" alt="dsh 0.1.x / 0.2.x"></a>
<a href="#存储布局"><img src="https://img.shields.io/badge/storage-Markdown-0f766e" alt="Markdown storage"></a>
</p>

<p><a href="README.md">简体中文</a> · <a href="README.en.md">English</a></p>

</div>

> **English** — Archivist (`dsh-archivist`) is a workspace-scoped memory plugin for DeepSeek Harness. It compiles sessions into a local Markdown wiki, recalls pages progressively, keeps user-confirmed contracts in the system prompt, and turns compaction into durable memory checkpoints instead of one-off summaries. Markdown is the source of truth, the index is rebuildable, and forgetting never deletes data.

> 对话会结束，上下文不该跟着消失。

`dsh-archivist` 把会话异步编译成本地 Markdown 记忆 wiki，在后续会话里按需渐进召回，并让用户确认过的长期契约始终出现在系统提示词中。

它不是向量数据库，不是常驻记忆服务，也不是把聊天记录整段塞回上下文的“全量回放”。它更像一座本地图书馆：**Markdown 是馆藏，索引是目录，召回是借阅，遗忘只是把书从推荐架上取下——书还在。**

<p align="center">
  <img src="assets/archivist-memory.png" alt="Archivist Memory Studio 面板" width="900">
  <br>
  <em>Memory Studio 面板：Archivist 的浏览器半边。</em>
</p>

---

## 它解决的四类失忆

| 失忆 | 表现 | Archivist 的应对 |
| --- | --- | --- |
| 跨会话失忆 | 新会话不知道上次做了什么决定 | 把会话编译成 Session Record、Daily Digest、Topic Page，供后续召回 |
| compaction 失忆 | 长会话被压缩后，早期细节从模型眼前消失 | compaction 发生时把被遮蔽片段编译落盘，并在编译完成前注入原始摘录作为 Rescue |
| 契约失忆 | 重要规则被预算截断、被压缩遮蔽，或只存在于某一轮对话 | Contract 独立于召回，每轮固定注入；超预算也不裁剪、不摘要 |
| 范围失忆 | 想限制模型只读当前项目，又担心旧项目的内容串进来 | 工作区是唯一作用域：默认 `<workspace>/.memory`，模型在别的工作区里没有任何记忆 |

---

## 核心特性

- **Markdown 是事实源，索引只是影子。** 标题、梗概、决策、主题、契约、衰减状态都在本地 Markdown 里，可搜索、diff、手改、备份和迁移。内存索引随时可以从文件重建。
- **工作区就是隔离边界。** 一个工作目录一个 `MemoryStore`；没有 Global 层，也没有跨工作区注册表。切换项目就是切换记忆。
- **渐进召回，而不是全文回放。** Standing Catalog → Memory Card → 整页 → 单个 Record Section；先给模型“有哪些可查”，再按需下钻。
- **遗忘是驱逐，不是删除。** 强度衰减只决定一条记忆是否还进入 Hot Set；文件永远保留。物理删除只有一个入口：用户显式 `purge`。
- **契约永远注入。** 用户确认过的规则不参与召回竞争；预算超了也不自动丢弃或摘要，由用户决定怎么修剪。
- **模型只读，用户拥有写权限。** 模型只有 `memory_search`、`memory_read` 和 `contract_propose`；Pin、Forget、确认契约、删除记忆全部由用户操作。
- **确定性优先。** 日期解析、主题匹配、BM25、衰减计算都是纯代码；LLM 只负责“把对话编译成结构化记忆”和“识别候选契约”。
- **记忆驱动的压缩。** 接近上下文阈值时，先把即将被遮蔽的区间编译成记忆，再注入一张紧凑的检查点卡片；编译失败、超时或卡片不够小时自动回退到通用摘要。

---

## 它如何工作

```text
 会话事件
    │
    ├─ 每轮结束：只盖 last_seq 戳（无 LLM、不阻塞）
    │
    └─ Ingestion Checkpoint（compaction / idle / end / 启动补录）
          │
          ├─ 规则脱敏
          ├─ LLM 编译
          └─ 写入本地 Markdown
                ├─ Session Record（Synopsis + 冻结 Section）
                ├─ Daily Digest（按日期）
                ├─ Topic Page / Topic Inbox（跨会话）
                └─ Contract 提案（等待用户确认）
                        │
                        │ 从 Markdown 重建
                        ▼
                 内存卡片索引（可丢弃）
                        │
      ┌─────────────────┼─────────────────┐
      ▼                 ▼                 ▼
 系统提示词          动态上下文          模型工具
 Contracts         Standing Catalog    memory_search
 （始终注入）       Router 命中的卡片   memory_read
                   Compaction Rescue   contract_propose
```

**编译发生在检查点，不发生在对话回合。** 每轮结束只记录进度；真正的 LLM 编译由 compaction、空闲、会话结束或下一次启动补录触发。会话结束检查点是尽力而为的：一次性宿主可能来不及编译，长驻宿主会在后台完成。

---

## 快速开始

### 前置条件

- 已安装 DeepSeek Harness（`dsh`）。
- 使用桌面、Web 或 headless profile 均可；记忆作用域始终是当前工作目录。
- 用 `dsh plugin` 安装时，pnpm 必须在 PATH 上（`dsh plugin` 只是 pnpm 的转发器，找不到会直接报 `pnpm not found on PATH`）。没有的话先 `corepack enable pnpm` 或 `npm i -g pnpm`。

### 1. 安装 host 插件

两种方式二选一。**只想用、不打算改代码**选 git 安装；**要改这个插件**选本地链接。

#### 方式 A：直接从 git 安装（推荐）

不用克隆、不用构建。仓库的 `files` 已包含构建产物 `lib/`，也没有 `prepare` 脚本，所以 pnpm 不会拦截构建：

```text
dsh plugin --profile desktop add github:ztruane/dsh-archivist
```

装完重启 dsh。pnpm 会把实际提交写进 profile 的 `pnpm-lock.yaml`，安装结果可复现：

```text
version: https://codeload.github.com/ztruane/dsh-archivist/tar.gz/<40 位提交>#path:...
```

想让插件页的“更新”按钮可用，可以换成钉死完整提交的写法：

```text
dsh plugin --profile desktop add github:ztruane/dsh-archivist#<40 位提交>
```

> **Windows 注意**：`dsh plugin` 在 Windows 上通过 `shell: true` 转发 pnpm，参数不做引号转义，所以 spec 里不能出现 `&`。像 `#<sha>&path:presets/memory-compaction` 这种组合写法会被 cmd 拆开。

#### 方式 B：克隆后链接（开发用）

```bash
git clone https://github.com/ztruane/dsh-archivist.git dsh-archivist
cd dsh-archivist
npm install
npm run build
```

如果 `npm install` 无法解析 dsh 的 peer 包，请先安装与你的 dsh 版本匹配的 `@deepseek-ai/dsh-*` 依赖（它们通常由 dsh 安装提供），再运行构建。

然后把插件链接进目标 profile：

```text
dsh plugin --profile desktop add link:/path/to/dsh-archivist
```

Windows 下路径写成 `link:D:/path/to/dsh-archivist`。安装后重启 dsh。链接方式下本地改动立即生效；git 方式下改动需要重新推送并重装。

插件自带 `cordis.patch.yml`，会把 host 插件插入 profile；浏览器半边通过 `package.json` 的 `dsh.client` 被发现，不需要手动改 HTML。

> 如果 `dsh plugin` 因 pnpm 或引号问题不可用，也可以直接改 profile 的 `package.json`：把 `dsh-archivist` 的依赖值写成 `github:ztruane/dsh-archivist`，再在 profile 目录跑一次 `pnpm install`。这条路径不需要 pnpm 在 PATH 上，也不需要额外的 bundle 同步步骤。

### 2. 第一次使用

1. 打开 dsh，正常进行一轮对话。
2. 等待空闲检查点（默认 10 分钟）或触发一次 compaction。
3. 打开侧边栏的“记忆”面板，或设置中的“记忆”分区。
4. 在设置里确认记忆目录和 Profile。
5. 用 `/memory status` 查看当前工作区、记忆目录、Profile 和 Hot Topics。

新记忆不会立刻出现：它需要一次检查点编译。桌面/Web 长驻宿主会在后台完成；一次性 headless 会话会在下一次启动时补录。

<details>
<summary><strong>可选：启用记忆压缩 preset（桌面 / Web）</strong></summary>

记忆插件本身只提供 host 服务；要让它接管上下文压缩，还需要一个 agent preset。桌面与 Web 的 `compaction` 服务按 preset 隔离，同一时间只能有一个引擎，所以**不要改安装目录里的 `standard`**。

`presets/memory-compaction` 是一份完整的 preset bundle：它复制了随安装包发布的 `standard` 声明，只把 `compaction-basic` 换成 `dsh-archivist/compaction`。preset 是 copy-only 的；升级 dsh 后重新复制 `standard.patch.yml` 并重新替换这一个 group 即可。

**dsh 0.2.x（当前桌面 / Web）**：`.agent-presets` 目录已不再读取，preset 必须是 bundle 声明。

两个包可以一次装完（本地链接）：

```text
dsh plugin --profile <profile> add link:/path/to/dsh-archivist link:/path/to/dsh-archivist/presets/memory-compaction
```

**从 git 安装时，preset 必须单独一条命令，并带上 `#path:` 子目录**——它的 `package.json` 在仓库的 `presets/memory-compaction/` 下，不加 `#path:` 会被当成仓库根那个包：

```text
dsh plugin --profile <profile> add github:ztruane/dsh-archivist
dsh plugin --profile <profile> add "github:ztruane/dsh-archivist#path:presets/memory-compaction"
```

实测这条 spec 解析出的包名是 `@dsh-archivist/compaction-preset`，不是仓库根名；`pnpm-lock.yaml` 里同样会锁到具体提交。两条都装完，`dsh.profile.bundles` 里已有的两个条目名正好对得上，不需要手改。

> 从 git 装的两个包**不要**合并成一条命令：`dsh plugin` 在 Windows 上不转义参数，而 `#path:...` 这种 spec 需要引号保护，交给 shell 拼接容易出错。

分两条安装本地链接也可以：

```text
dsh plugin --profile <profile> add link:/path/to/dsh-archivist
dsh plugin --profile <profile> add link:/path/to/dsh-archivist/presets/memory-compaction
```

在 0.2.2-rc.5 上，`dsh plugin add` 装完依赖后会把新装且声明了 `dsh.bundle` 的包自动追加到该 profile `package.json` 的 `dsh.profile.bundles`；在桌面/Web 的“插件”页安装本地 bundle 效果相同。更早的 0.2.x 若没有自动写入，手动把 `@dsh-archivist/compaction-preset` 加进 `dsh.profile.bundles` 即可。

**dsh 0.1.x（旧版）**：仍使用目录式 preset，复制 `preset.yml` 和 `agent.cordis.yml`：

```powershell
# Windows PowerShell
New-Item -ItemType Directory -Force "$HOME/.dsh/.agent-presets/memory-compaction" | Out-Null
Copy-Item /path/to/dsh-archivist/presets/memory-compaction/preset.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
Copy-Item /path/to/dsh-archivist/presets/memory-compaction/agent.cordis.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
```

```bash
# macOS / Linux
mkdir -p "$HOME/.dsh/.agent-presets/memory-compaction"
cp /path/to/dsh-archivist/presets/memory-compaction/preset.yml /path/to/dsh-archivist/presets/memory-compaction/agent.cordis.yml "$HOME/.dsh/.agent-presets/memory-compaction/"
```

两种装法都不会让 preset 自动生效：重启 dsh 后，在 agent 选择器里主动选中 **“记忆压缩模式”**。接近阈值时，它先编译被遮蔽的区间并注入 `【记忆检查点】` 卡片；编译失败、超时或卡片不够小时自动退回通用摘要。

> 不用这个 preset 也可以正常使用记忆插件；dsh 会继续使用内置的 `compaction-basic`。手动 `/compact` 在当前 MVP 里仍走通用摘要路径。

</details>

---

## 命令与工具

### 模型工具（只读 / 仅提案）

| 工具 | 作用 | 边界 |
| --- | --- | --- |
| `memory_search(query?, date?)` | 按关键词或日期搜索，返回最多 8 张 Memory Card | 只搜索当前工作区；不改变强度 |
| `memory_read(ref)` | 读整页，或读 `page.md#s3` 单个 Section | 只允许当前工作区根目录下的 ref；会 Touch 该页 |
| `contract_propose(text)` | 提交一条**待确认**契约提案 | 绝不直接生效；用户确认后才写入 |

### `/memory` 命令（仅用户）

命令结果只回显给用户，不进入模型历史。

| 命令 | 作用 |
| --- | --- |
| `/memory` 或 `/memory status` | 查看工作区根目录、Profile、卡片统计、Hot Topics、契约统计 |
| `/memory pin <标题>` | 置顶一条 Session / Topic 记忆，移出衰减曲线 |
| `/memory forget <标题>` | 立即移出 Hot Set；文件保留 |
| `/memory profile <standard / light / long>` | 切换当前工作区的 Profile |
| `/memory root <path / default>` | 切换存储位置；旧文件不搬迁 |
| `/memory contract list` | 列出生效、待确认、已撤回契约 |
| `/memory contract add <规则>` | 直接添加一条当前工作区契约 |
| `/memory contract confirm <P-id>` | 确认提案；可指定旧契约让位或双方并存 |
| `/memory contract retract <C-id>` | 撤回契约，转为 Superseded |
| `/memory repair` | 从 Session Record 重建索引与 Daily Digest |
| `/memory purge` | 物理删除当前工作区的记忆；这是唯一的删除入口 |

### 记忆面板（Memory Studio）

桌面端的“记忆”面板提供：

- **概览**：记忆星图、热/温/冷统计、最近浮现、契约速览、记忆目录与工作区。
- **时间线**：按日期浏览 Session Record 与 Daily Digest。
- **主题**：Topic Page 列表与 Topic Inbox 晋升。
- **契约**：生效 / 待确认 / 已撤回列表、预算占用、冲突裁决、手动添加。
- **设置**：存储位置、Profile 与曲线预览、自定义数字、编译模型、重建与 Purge。
- **检索与阅读器**：关键词 / 日期搜索，打开整页或单个 Section，Pin / Forget。

界面跟随桌面明暗主题；窄窗口下切换为单列布局。

---

## 配置

设置既可以通过桌面设置页修改，也可以直接编辑 dsh 的 YAML 配置。

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `root` | 空 | 空 = `<workspace>/.memory`；相对路径按工作区解析；`~` / 绝对路径作为共享基座并按 `ws-<hash>` 分区。修改后热切换，旧文件保留 |
| `profile` | `standard` | `standard` / `light` / `long` / `custom` |
| `custom` | — | `profile: custom` 时使用的数字 |
| `workspaceOverrides` | — | 工作目录绝对路径 → Profile，覆盖安装级默认 |
| `compileProvider` / `compileModel` | 空 | 编译所用模型路由；空 = 跟随会话自身模型 |
| `idleSeconds` | `600` | 空闲检查点等待秒数；`0` 表示关闭 idle 检查点 |
| `ingest` | `true` | 设为 `false` 暂停所有检查点；原始日志不受影响 |
| `log` | `false` | 向 stderr 输出摄入 / 召回日志 |

### 存储位置

`root` 留空（默认）时，每个工作区把自己的记忆放在 `<workspace>/.memory`。项目自带记忆，删除或移动项目目录时记忆随之移动，备份也只是备份项目目录。

也可以配置相对路径或共享基座：

- **相对路径**（例如 `.dsh/memory`）按工作区解析，仍然是 `<workspace>/.dsh/memory`。
- **`~` 或绝对路径**作为共享基座，每个工作区在基座下使用独立的 `ws-<hash>` 子目录。分区之间仍然互相不可见。

修改根目录是热切换：立刻切换当前存储根，在新根目录上重新扫描；旧根目录的文件原样保留，不搬迁、不删除。

### Memory Profile

| Profile | Session 半衰期 | Topic 半衰期 | 常驻目录 | 最近天数 | 召回预算 |
| --- | --- | --- | --- | --- | --- |
| **Standard** | 3 → 90 天 | 7 → 365 天 | 20 条 | 7 天 | 2400 字符 |
| **Light** | 1 → 14 天 | 3 → 60 天 | 10 条 | 3 天 | 1200 字符 |
| **Long** | 14 → 365 天 | 30 → 不设上限 | 40 条 | 14 天 | 4000 字符 |
| **Custom** | 自定义 | 自定义 | 自定义 | 自定义 | 自定义 |

Profile 只调数字：衰减公式、Touch 规则、分层逻辑、召回路径在所有档位下共用同一条代码路径。

---

## 存储布局

默认 `root` 为空时：

```text
<workspace>/.memory/
├── sessions/<session-id>.md    # Session Record
├── daily/<YYYY-MM-DD>.md       # Daily Digest
├── topics/<slug>.md            # Topic Page
├── inbox/<slug>.md             # Topic Inbox
├── contracts/
│   ├── workspace.md            # 当前工作区契约
│   └── proposals.md            # 待确认提案
└── .locks/                     # 跨进程写锁（短暂存在）
```

如果 `root` 配成绝对路径或 `~`，同一份布局放在共享基座的分区里：

```text
<shared base>/
└── ws-<hash>/                  # 一个工作区一个分区
    └── ...
```

无论哪种配置，一个工作区的 Store 只扫描自己的根目录，不会读取同级分区。

---

## 记忆驱动的压缩

默认的 `compaction-basic` 在上下文接近阈值时生成一次性通用摘要。Archivist 的 preset 把它替换成 `dsh-archivist/compaction`：

1. 在压缩提交之前，把即将被遮蔽的 `shadowedSeqs` 编译进当前工作区的记忆 wiki。
2. 用一张紧凑的 **Memory Checkpoint** 卡片替代原来的整段摘要；卡片只带会话梗概、最新 Record Section、主题 ref 和 `memory_read` 指针。
3. 下一条用户消息决定要不要真正召回整页，而不是把所有细节重新塞回上下文。
4. 编译失败、取消、超时，或卡片没有比被遮蔽区间更小时，自动回退到 basic 摘要。记忆编译不可用不会阻塞 compaction。

该回退逻辑由 `MemoryCompactionEngine` 实现，保证记忆编译不可用时压缩仍能提交。

---

## 隐私与边界

### 本地存储，不等于本地编译

记忆文件、索引、契约都只写本地。但 **Ingestion 需要调用 LLM**：被编译的对话文本会发送到你配置的模型路由（默认跟随会话自身模型，也可用 `compileProvider` / `compileModel` 指定）。

这是 local-first 的诚实边界：存储与索引在本地，编译仍然是一次模型调用。敏感场景可以用 Light Profile 缩短保留期、暂停摄入，或指定独立的编译模型。

### 编译时脱敏

在事件文本进入编译器或写入 Markdown 之前，会经过确定性的正则清洗：

- 私钥块（PEM private key）
- JWT
- `sk-` API key
- GitHub token
- AWS access key
- Slack token
- `Bearer` token
- `password:` / `api_key=` / `token:` 等赋值形态的密钥

命中处替换为 `[REDACTED:<类别>]`。不使用 LLM 做脱敏：密钥形态高度规则化，规则清单可审计、可复现。

### 原始日志不在保护范围内

脱敏只作用于**编译产物**。原始会话日志属于 dsh，插件不复制、不改写，因此原始日志中的密钥不在本插件的保护范围内。这是一个明确记录的边界。

### 删除

- **Forgetting 永不删文件。**
- 物理删除只有一个入口：用户显式执行 `/memory purge`，或在记忆面板输入 `PURGE` 确认。
- 默认不按保留期自动删除；记忆目录会在工作区被移除后留在原处，直到用户显式清理。
- Purge 只删除当前工作区的记忆目录；原始 session log 和其他工作区不受影响。

---

## 兼容性

> 命名：项目、仓库和包名均为 **Archivist** / `dsh-archivist`；preset bundle 的包名是 `@dsh-archivist/compaction-preset`，preset 的内部 id 仍是 `memory-compaction`，以保持已有会话的预设选择不变。

- **dsh 0.2.x（桌面 / Web）**：推荐使用 bundle 形式的 preset，已验证桌面 `0.2.2-rc.5`。
- **dsh 0.1.x**：使用 `~/.dsh/.agent-presets/memory-compaction/` 目录式 preset。
- 不依赖向量数据库、外部服务或常驻守护进程。
- 桌面/Web 长驻宿主会在后台完成补录；一次性 headless 会话可能要到下一次启动才看到上一会话的记忆。

---

## 开发

开发需要 Node.js 22+（`selftest` 使用 `--experimental-strip-types`）。

```bash
npm install
npm run typecheck      # tsc --noEmit
npm run build          # 生成 lib/
npm run selftest       # 脱敏、存储、路由、遗忘曲线、压缩卡片等无依赖自测
node --check client/client.js
```

项目结构：

```text
src/          host 插件：存储、摄入、召回、契约、压缩引擎、工具
client/       浏览器模块：Memory Studio 面板
presets/      记忆压缩 preset（0.2.x bundle + 0.1.x 目录式文件）
dev/          本地 e2e patch 与测试产物（不应提交）
```

---

## 设计文档

README 覆盖了主要设计、存储、召回、隐私与取舍。更长的设计指南与 ADR 保存在本地，不随仓库发布。

术语的精确含义见 [GLOSSARY.md](GLOSSARY.md)。

---

## 状态与边界

这是一个可用的 MVP，不是“全自动记忆黑盒”。当前明确保留的边界：

- 手动 `/compact` 仍走通用摘要路径；记忆驱动只接管自动 pressure / overflow。
- 主题不自动合并；Topic Inbox 只做“第一次出现”的缓冲。
- 存储会持续增长；没有自动保留期删除，靠 cold 分层和用户 `purge` 控制。
- 工作区就是隔离边界；跨项目复用请显式复制 Markdown 文件。
- 契约溢出要用户修剪；插件不会替用户做取舍。

---

## 参与贡献

- 开发、测试与提交规范：[CONTRIBUTING.md](CONTRIBUTING.md)
- 安全问题：请按 [SECURITY.md](SECURITY.md) 私下报告，不要在公开 issue 里贴密钥、会话日志或私人记忆。
- 版本记录：[CHANGELOG.md](CHANGELOG.md)

---

## License

[MIT](LICENSE)

---

> 对话可以结束。你确认过的规则、做过的决定、走过的弯路，不应该跟着一起消失。
