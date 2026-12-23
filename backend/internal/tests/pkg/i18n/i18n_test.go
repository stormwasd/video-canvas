package i18n_test

import (
	"context"
	"testing"

	. "video-canvas/internal/pkg/i18n"
)

func TestResolveLocale(t *testing.T) {
	cases := []struct {
		header string
		want   string
	}{
		{"", ZhCN}, // CLI、脚本不带请求头：保持现在的中文
		{"zh-CN", ZhCN},
		{"zh-TW", ZhCN}, // 本期没有繁中，zh* 都用简中
		{"zh", ZhCN},
		{"en-US", EnUS},
		{"en-GB,en;q=0.9", EnUS},
		{"ja", EnUS},    // 认不出的语言一律英文
		{"fr-FR", EnUS}, // 同上
		{"ja,en;q=0.5", EnUS},
		{"en;q=0.3,zh;q=0.9", ZhCN},          // 按 q 值排序
		{"en-GB,en;q=0.9,zh-CN;q=0.8", EnUS}, // q 相同按出现顺序
		{"zh-CN;q=0", EnUS},                  // q=0 表示不接受，又没有其他可识别语言
		{"  EN-us  ", EnUS},                  // 大小写和空白
		{"*", EnUS},
	}
	for _, c := range cases {
		if got := ResolveLocale(c.header); got != c.want {
			t.Errorf("ResolveLocale(%q) = %q，期望 %q", c.header, got, c.want)
		}
	}
}

func TestT(t *testing.T) {
	// en-US.json 里固定带一条测试用的 key，见 locales/en-US.json 的 "test.greeting"
	if got := T(EnUS, "test.greeting", "你好，{{name}}", map[string]any{"name": "Kule"}); got != "Hello, Kule" {
		t.Fatalf("英文翻译不对：%q", got)
	}
	if got := T(ZhCN, "test.greeting", "你好，{{name}}", map[string]any{"name": "连镜"}); got != "你好，连镜" {
		t.Fatalf("中文应直接用源文案：%q", got)
	}
	// 英文缺 key：退回中文源文案，不返回 key 本身
	if got := T(EnUS, "test.missing", "缺少的文案", nil); got != "缺少的文案" {
		t.Fatalf("缺 key 应退回中文：%q", got)
	}
	// 未知语言按默认语言（中文）处理
	if got := T("xx", "test.greeting", "你好", nil); got != "你好" {
		t.Fatalf("未知语言应退回中文：%q", got)
	}
	// 没传的参数保留占位，方便发现漏传
	if got := T(EnUS, "test.greeting", "你好，{{name}}", nil); got != "Hello, {{name}}" {
		t.Fatalf("缺参数时应保留占位：%q", got)
	}
	// 数字参数
	if got := T(ZhCN, "x", "最多 {{n}} 个", map[string]any{"n": 32}); got != "最多 32 个" {
		t.Fatalf("数字参数替换不对：%q", got)
	}
}

func TestContextLocale(t *testing.T) {
	ctx := context.Background()
	if got := FromContext(ctx); got != ZhCN {
		t.Fatalf("没有语言时应为默认中文：%q", got)
	}
	if got := FromContext(WithLocale(ctx, EnUS)); got != EnUS {
		t.Fatalf("应取回写入的语言：%q", got)
	}
}

func TestPlaceholders(t *testing.T) {
	got := Placeholders("{{a}} 和 {{b}}，再来一次 {{a}}")
	if len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Fatalf("占位提取不对：%v", got)
	}
}
