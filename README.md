# Gemini 4 前缀缓存 1.0.0

适配目标为 iOS TauriTavern v2.5.1 的 Google AI Studio 直连。仅在 makersuite、无 reverse_proxy、匹配模型时处理。默认接受 gemini-4-argon 和 gemini-4-carbon，可在扩展面板填写另一个精确 ID。不会自动切换模型。旧项目的 Argon 已转至 Carbon 计费，新项目请在 TT 选择或自定义 gemini-4-carbon。

## 安装和停用

1. 解压后将 manifest.json 和 index.js 放入自己可匿名读取的 HTTPS Git 仓库根目录。无需上传聊天、密钥或预设。
2. TT 的扩展管理中选择安装扩展，粘贴仓库克隆地址，例如 https://github.com/你的用户名/你的仓库.git 。按提示允许来源并重载。此版本安装器不接受本 ZIP 或单个 JS 链接。
3. 打开扩展设置中的「Gemini 4 前缀缓存」。取消勾选可恢复原样发送。若使用下面的标记，停用、换模型或改用代理前请删除标记，避免标记直接发给模型。

## 使用

先复制预设。固定的规则、角色设定和常驻世界书放在前面，近期对话和动态信息尽量放到末尾。保持工具列表、思考等级、输出格式稳定。不要为凑门槛填充无关文本。

仅检查请求最前面连续的纯文本 system 消息。普通文本里的独立时间行（如“当前时间：12:34”）会自动后移。含 XML 标签、代码围栏的消息关闭自动识别。需要移动其他独立段落时可写成以下形式，两个标记必须各占一行且在同一条系统消息中。

```text
[[TT_DYNAMIC]]
当前时间：{{time}}
日期：{{date}}
[[/TT_DYNAMIC]]
固定角色背景放这里
```

插件只在发送时把这些段落合并到开头系统区末尾，保持 system 身份。段落顺序变化可能影响含义。避免标记依赖上下文的指令或示例。若动态内容仍位于历史前，后面的历史可能无法命中。若预设支持直接把动态信息放到聊天末尾，优先使用该布局。复杂系统消息或标记异常时整个请求原样发送。不修改原聊天，不读密钥，不发额外请求。

## 验证

使用同一模型和预设，以超过 4096 token 的相同开头连续对话数轮。扩展面板显示本聊天最近一条助手回复的 TT 用量，包含其他模型的回复。缓存比例为 cached_tokens / input_tokens，无统计时显示未知。首次冷请求通常没有收益，短追加、过期、工具变更都可能降低命中。请对比前后多轮结果，命中率不等于账单节省比例。插件不创建显式缓存，不保证命中。

[Google 缓存](https://ai.google.dev/gemini-api/docs/caching) · [模型目录](https://ai.google.dev/gemini-api/docs/models) · [TT 扩展安装机制](https://github.com/Darkatse/TauriTavern/blob/v2.5.1/docs/CurrentState/ThirdPartyExtensions.md) · [请求接口](https://github.com/Darkatse/TauriTavern/blob/v2.5.1/src/scripts/openai.js)
