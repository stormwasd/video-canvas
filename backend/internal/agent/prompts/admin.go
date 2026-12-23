package prompts

import (
	_ "embed"
	"strconv"
	"strings"

	"video-canvas/internal/provider/pluginproto"
)

//go:embed admin.md
var admin string

// Admin 返回带当前插件准备请求上限和模型 JSON Schema 的后台提示词。
func Admin(schema []byte) string {
	return AdminLocale(schema, "zh-CN")
}

// AdminLocale 返回按请求语言约束 Agent 回复的后台提示词。
func AdminLocale(schema []byte, locale string) string {
	prompt := strings.ReplaceAll(admin, "{{max_prepare_requests}}", strconv.Itoa(pluginproto.MaxPrepareRequests))
	if locale == "en-US" {
		prompt = strings.Replace(prompt, "回复用中文，简洁；", "Reply concisely in English. Keep administrator-provided content and upstream text unchanged. ", 1)
	}
	return prompt + "\n<模型字段 Schema>\n" + string(schema) + "\n</模型字段 Schema>\n"
}
