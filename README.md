# dsh-companion

给 DSH 里的**单个 agent** 装上长期记忆、五维情绪和可编辑人设的插件。

- 记忆：事实 / 事件 / 约定 / 反思四类，写入去重、矛盾覆盖、按需检索
- 情绪：好感 / 信任 / 心情 / 唤醒 / 安全感，半衰期衰减，四标签派生
- 人设：基础信息、基调、口吻（自称/口头禅/示例）、小目条池，按关键词命中注入
- 会话隔离：每个 DSH 会话独立记忆、情绪、人设、设置
- 向量检索：可选，OpenAI 兼容 `/v1/embeddings`，自带探测与回填
- 设置界面：WeChat 风格，深色侧栏 + 白卡，支持全屏

## 安装

```powershell
# 克隆到任意目录
git clone https://github.com/<you>/dsh-companion.git D:\dsh-companion

# 装进 web profile（路径换成你的）
dsh plugin --profile web add "file:D:\dsh-companion"

# 重启 dsh web
```

安装后：

1. 新会话选择 preset「记忆陪伴」；
2. 设置 → 记忆与情绪，会看到 会话 / 人设 / 记忆 / 情绪 / 消息；
3. 会话列表里选中当前会话，先填人设，再开始聊。

> 插件包含一个宿主行（`companion-host`）和一个 preset（`companion`）。
> 宿主行负责存储与 HTTP 路由；preset 行负责给会话注入。

## 数据目录

```
$DSH_HOME/storages/companion/
  sessions/<sessionId>/
    memories.jsonl      记忆
    character.json      人设（含口吻与小目条）
    state.json          情绪
    settings.json       话术/节奏/向量/抽取
    pending.json        待确认设定
    appraisals.jsonl    情绪评价记录
```

每个 DSH 会话一份，互不影响。删除会话会同时删掉 DSH 那边的会话记录。

## 检索

写入时自动加主题锚点（`[名字 — 主题]`），提升向量区分度

1. 词法 BM25（中文字二元）
2. 向量余弦（可选，需本地 embedding 服务）
3. 时间衰减、重要度、心境一致、RRF 融合
4. MMR 去冗余，按 token 预算截断

注入分五段：`[当前]` / `[她记得]` / `[最近]` / `[约定]` / `[她的想法]`。

`[当前]` 是由 predicate 取最新有效值生成，例如“手机：安卓”，解决新旧事实并列冲突。

## 向量模型（可选）

任何 OpenAI 兼容的 embedding 服务：

- llama.cpp：`llama-server -m bge-m3.gguf --embedding --pooling cls --port 1235`
- LM Studio / Ollama 的 `/v1` 也可以

设置 → 记忆 → 管理 → 记忆维护：

1. 点「自动检测」（扫 1235 / 11434 / 1234 / 8080 / 8000）
2. 或手填地址、模型、维度
3. 点「检测」做语义自检
4. 通过后「启用并回填」；换模型后点「重算全部」

服务没开时自动退回词法，不影响对话。

## 人设

`character.json` 里是结构化数据：

```json
{
  "name": "千问",
  "persona": "一段人物描述",
  "brief": "性格与说话方式",
  "voice": {
    "self": "本小姐",
    "catchphrases": ["好呀好呀", "奶茶"],
    "examples": [{ "user": "你今天好漂亮", "her": "突然说这个干嘛。本小姐哪天不漂亮。" }]
  },
  "facts": [{ "text": "手机：安卓", "keys": ["手机"], "who": "you", "enabled": true }]
}
```

- `voice` 与 `facts` 都在设置页里编辑；
- 小目条按关键词或拼音首字母命中才注入，没命中取前 8 条；
- 系统提示词由插件接管（`complete` section），preset 里不要再挂 `dsh-persona`。

## 她的设定（想象层）

模型即兴编出的“她自己的世界”（家庭、朋友、经历、物件）会写入独立的 `canon` 层，而不是混进事实记忆。

- 注入为 `[她的设定]`，与 `[她记得]` 分开；
- 只允许关于她自己的内容，涉及用户的事实一律拒绝；
- 与已有设定冲突时进入待确认，不直接覆盖；
- 记忆管理页可筛选「设定」，可编辑/删除；删除等于这段没发生过；
- 开关在 记忆 → 管理 → 记忆维护。

## 记忆工具（可选）

设置 → 记忆 → 管理 → 记忆维护 → 「允许模型读写记忆」：

- `memory_search`：按关键词搜索记忆
- `memory_add`：写入一条记忆
- `memory_update`：按 id 修改

默认关闭，开启后模型才能主动改记忆；不需要时保持关闭，避免破坏角色扮演。

## 自动归纳

开启后每 N 天把近期事件压成一条反思，写入 `[她的想法]`。手动入口在记忆维护里。

## 评测

```bash
node scripts/eval.mjs --session <sessionId>              # 纯词法
node scripts/eval.mjs --session <sessionId> --embed http://127.0.0.1:1235  # 词法+向量
```

20 条人工样本，算 Recall@5。参考基线（108 条记忆）：纯词法 50%，加 bge-m3 向量 80%。

## 测试

```bash
node --test test/          # 需要 Node 22+
# 沙箱里 spawn 受限时逐个跑：
node test/compose.test.js
```

## 已知限制

- 中文近义改写（“第一次见面” vs “第一次遇见”）向量模型区分度有限，靠置顶或改文本解决；
- 省略句（“换了”）不会触发换新检测，需要完整说“我手机换成安卓了”；
- 未实现：主动消息、日程提醒、朋友圈、多角色同时在线。

## License

MIT
