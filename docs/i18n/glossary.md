# 术语表（中 → 英）

翻译界面文案、错误信息和对外文档时，统一使用这里的译法。新增一个产品概念时，先把它加进这张表，再写翻译。设计依据见 [国际化设计](../design/国际化/国际化.md) §6.7。

## 翻译规则

1. **一个概念只用一种译法**。同一个中文词在任何地方都译成同一个英文词，不换同义词。
2. **品牌名和模型名不翻译**：Kule、Kule Agent、OpenAI、Seedance、Sora、Veo、Kling、Vidu、MiniMax、Suno 等原样保留。
3. **插值变量和标签原样保留**：`{{count}}`、`{{name}}`、`<b>…</b>` 的名字和数量必须与中文一致，不能增加也不能删除。
4. **英文尽量短**。同样的意思英文通常比中文长，按钮、标签、表头要优先压缩，不要逐字直译。
5. **大小写**：按钮、菜单项、表单标签用句首大写（Sentence case，如 “Add node”）；产品模块名用标题大写（如 “Drama Studio”）。
6. **按钮以动词开头**：“生成视频” → “Generate video”，不写 “Video generation”。
7. **语气**：直接、口语化，用 “you”；不用 “please” 开头的长句，错误提示先说发生了什么，再说怎么办。
8. **数字、日期、时长不写在文案里**，交给 `i18n/format.ts` 按语言格式化。

## 品牌

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 连镜 | Kule | 产品名。读作 /kuːl/，取自库里肖夫效应（Kuleshov Effect） |
| 小镜 | Kule Agent | 画布里的 Agent |
| 意义，在镜头之间。 | Meaning lives between the shots. | 标语 |

## 产品模块

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 画布 / 无限画布 | Canvas / Infinite canvas | |
| 短剧工作室 | Drama Studio | |
| 短剧 | short drama | 普通名词，小写 |
| 营销工作室 | Marketing Studio | |
| 营销片 | promo video | |
| 3D 导演台 | 3D director's desk | |
| 首页对话 | Home conversations | |
| 资产库 / 个人资产库 | Asset library / Personal asset library | |
| 剪辑工作台 | Editing workspace | |
| 音色库 | Voice library | |
| 真人库 | Real-person library | 经过备案的真人形象 |
| 管理后台 / 后台 | Admin console | |
| 个人中心 | Profile | |

## 画布与节点

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 节点 | node | |
| 连线 | connection | 不用 edge 或 link |
| 分组 | group | |
| 上游 / 下游 | upstream / downstream | |
| 参考图 | reference image | |
| 首帧 / 尾帧 | first frame / last frame | |
| 截取帧 | capture frame | |
| 扩图 | outpaint | |
| 画幅 | aspect ratio | |
| 时长 | duration | |
| 历史版本 | version history | |
| 撤销 / 重做 | undo / redo | |
| 实时协作 | real-time collaboration | |

## 短剧与创作

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 剧本 | script | |
| 大纲 / 故事大纲 | outline / story outline | |
| 分集 | episode | |
| 角色 / 角色卡 | character / character card | |
| 场景 | scene | |
| 道具 | prop | |
| 资产 | asset | 角色、场景、道具等可复用的设定 |
| 素材 | media | 上传或生成的图片、视频、音频文件 |
| 故事板 | storyboard | 一集的镜头规划 |
| 分镜 | shot | 故事板里的单个镜头；不译作 storyboard |
| 镜头 | shot | 与“分镜”同义时用 shot；指摄像机时用 camera |
| 片段 | clip | |
| 成片 | final cut | |
| 提示词 | prompt | |
| 题材 | genre | |

## 生成与计费

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 生成 | generate / generation | 动词用 generate |
| 生成任务 | generation task | |
| 排队中 / 生成中 / 已完成 / 失败 / 已取消 | Queued / Generating / Done / Failed / Canceled | 美式拼写 canceled |
| 积分 | credits | |
| 冻结 / 扣除 / 退回 | hold / charge / refund | |
| 充值 | top up | |
| 用量 | usage | |

## 后台与配置

| 中文 | 英文 | 说明 |
| --- | --- | --- |
| 渠道 | channel | |
| 模型 | model | |
| 插件 | plugin | |
| 启用 / 停用 | enable / disable | |
| 草稿 | draft | |
| 校验 | validate | |
| 试跑 | test run | |
| 发布 / 回滚 | publish / roll back | 名词用 rollback |
| 备案 | filing | 真人形象的平台备案 |
| 技能 | skill | Agent 技能 |
| 公告 | announcement | |
| 存储 / 存储配置 | storage | |
| 超级管理员 / 管理员 | super admin / admin | |
| 审计日志 | audit log | |
