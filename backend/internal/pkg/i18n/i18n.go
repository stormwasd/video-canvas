// Package i18n 负责后端面向用户文案的多语言渲染。
//
// 约定（设计见 docs/design/国际化/国际化.md §6.5 和 §13）：
//   - 中文是源语言，直接写在 Go 代码里，调用方把它作为 fallback 传进来；
//   - 只有英文需要翻译表，放在 locales/en-US.json，用 go:embed 打进二进制；
//   - 插值写成 {{name}}，和前端 i18next 一致。
package i18n

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"go.uber.org/zap"

	"video-canvas/internal/pkg/logger"
)

// 支持的语言。
const (
	ZhCN = "zh-CN"
	EnUS = "en-US"
	// Default 是请求没带语言时用的语言：CLI、脚本和旧客户端的行为保持不变。
	Default = ZhCN
)

//go:embed locales/*.json
var localeFS embed.FS

// catalogs 是除中文外各语言的翻译表：语言 → key → 文案。
var catalogs = mustLoad()

func mustLoad() map[string]map[string]string {
	out := map[string]map[string]string{}
	for _, loc := range []string{EnUS} {
		raw, err := localeFS.ReadFile("locales/" + loc + ".json")
		if err != nil {
			panic(fmt.Sprintf("i18n: 读取 %s 失败：%v", loc, err))
		}
		m := map[string]string{}
		if err := json.Unmarshal(raw, &m); err != nil {
			panic(fmt.Sprintf("i18n: %s 不是合法的扁平 JSON：%v", loc, err))
		}
		out[loc] = m
	}
	return out
}

// ResolveLocale 按 Accept-Language 选出语言：zh* 用简体中文，其他能解析出的语言一律英文；没有请求头时用中文。
func ResolveLocale(header string) string {
	header = strings.TrimSpace(header)
	if header == "" {
		return Default
	}
	type tag struct {
		lang string
		q    float64
		idx  int
	}
	var tags []tag
	for i, part := range strings.Split(header, ",") {
		fields := strings.Split(strings.TrimSpace(part), ";")
		lang := strings.ToLower(strings.TrimSpace(fields[0]))
		if lang == "" {
			continue
		}
		q := 1.0
		for _, f := range fields[1:] {
			f = strings.TrimSpace(f)
			if v, ok := strings.CutPrefix(f, "q="); ok {
				if p, err := strconv.ParseFloat(v, 64); err == nil {
					q = p
				}
			}
		}
		if q <= 0 {
			continue
		}
		tags = append(tags, tag{lang, q, i})
	}
	sort.SliceStable(tags, func(a, b int) bool { return tags[a].q > tags[b].q })
	for _, t := range tags {
		if strings.HasPrefix(t.lang, "zh") {
			return ZhCN
		}
		if strings.HasPrefix(t.lang, "en") {
			return EnUS
		}
	}
	return EnUS
}

// FromRequest 取请求的语言：优先用中间件写进 context 的值，没有时直接解析请求头。
func FromRequest(r *http.Request) string {
	if v, ok := r.Context().Value(ctxKey{}).(string); ok {
		return v
	}
	return ResolveLocale(r.Header.Get("Accept-Language"))
}

type ctxKey struct{}

// WithLocale 把语言写进 context，service 层据此渲染需要按语言输出的内容。
func WithLocale(ctx context.Context, locale string) context.Context {
	return context.WithValue(ctx, ctxKey{}, locale)
}

// FromContext 取 context 里的语言，没有时返回默认语言。
func FromContext(ctx context.Context) string {
	if v, ok := ctx.Value(ctxKey{}).(string); ok {
		return v
	}
	return Default
}

// T 渲染一条文案：中文直接用 fallback（源文案）；其他语言查翻译表，查不到时退回 fallback 并记一次告警。
func T(locale, key, fallback string, params map[string]any) string {
	text := fallback
	if locale != ZhCN {
		if m, ok := catalogs[locale]; ok {
			if v, ok := m[key]; ok {
				text = v
			} else if key != "" {
				warnMissing(locale, key)
			}
		}
	}
	return fill(text, params)
}

// Has 报告某语言的翻译表里有没有这个 key（中文是源语言，总是视为有）。
func Has(locale, key string) bool {
	if locale == ZhCN {
		return true
	}
	_, ok := catalogs[locale][key]
	return ok
}

// Keys 返回某语言翻译表的全部 key（已排序），供测试检查孤儿翻译。
func Keys(locale string) []string {
	m := catalogs[locale]
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

var placeholderRe = regexp.MustCompile(`\{\{\s*(\w+)\s*\}\}`)

// Placeholders 返回文案里去重、排序后的 {{占位}} 名，用来核对中英文的插值是否一致。
func Placeholders(text string) []string {
	var out []string
	seen := map[string]bool{}
	for _, m := range placeholderRe.FindAllStringSubmatch(text, -1) {
		if !seen[m[1]] {
			seen[m[1]] = true
			out = append(out, m[1])
		}
	}
	sort.Strings(out)
	return out
}

// Fill 把 {{name}} 换成参数值；没传的参数保留原样，方便发现漏传。
func Fill(text string, params map[string]any) string { return fill(text, params) }

func fill(text string, params map[string]any) string {
	if len(params) == 0 || !strings.Contains(text, "{{") {
		return text
	}
	return placeholderRe.ReplaceAllStringFunc(text, func(m string) string {
		name := placeholderRe.FindStringSubmatch(m)[1]
		if v, ok := params[name]; ok {
			return fmt.Sprint(v)
		}
		return m
	})
}

var warned sync.Map

// warnMissing 对每个缺失的 key 只告警一次，避免刷屏。
func warnMissing(locale, key string) {
	if _, loaded := warned.LoadOrStore(locale+"\x00"+key, true); loaded {
		return
	}
	logger.L().Warn("i18n: 缺少翻译，已退回中文", zap.String("locale", locale), zap.String("key", key))
}
