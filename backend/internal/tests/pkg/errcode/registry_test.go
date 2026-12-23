package errcode_test

import (
	"fmt"
	"slices"
	"testing"

	. "video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/i18n"
)

// 每条预定义的错误码都要有英文翻译，且英文里的 {{占位}} 与中文一致。
func TestEveryErrorCodeHasEnglish(t *testing.T) {
	defs := Registered()
	if len(defs) < 250 {
		t.Fatalf("注册表里只有 %d 条，预定义错误码没有全部登记", len(defs))
	}
	missing := 0
	for _, e := range defs {
		key := fmt.Sprintf("errors.%d", e.Code)
		if e.Key != key {
			t.Errorf("%d 的 Key 应为 %s，实际 %q", e.Code, key, e.Key)
		}
		if !i18n.Has(i18n.EnUS, key) {
			missing++
			t.Errorf("缺英文翻译：%s（%s）", key, e.Msg)
			continue
		}
		zh, en := i18n.Placeholders(e.Msg), i18n.Placeholders(i18n.T(i18n.EnUS, key, "", nil))
		if !slices.Equal(zh, en) {
			t.Errorf("%s 的占位不一致：中文 %v，英文 %v", key, zh, en)
		}
	}
	if missing > 0 {
		t.Logf("共缺 %d 条英文翻译", missing)
	}
}

// WithText 的 Msg 是填好参数的中文，日志和直接读 Msg 的地方看到的是完整句子；模板和参数留给其他语言渲染。
func TestWithTextFillsChineseMsg(t *testing.T) {
	e := ErrInvalidParams.WithText("errors.x", "还可尝试 {{n}} 次", map[string]any{"n": 3})
	if e.Msg != "还可尝试 3 次" {
		t.Fatalf("Msg 应是填好参数的中文：%q", e.Msg)
	}
	if e.Key != "errors.x" || e.Params["n"] != 3 || e.Code != ErrInvalidParams.Code {
		t.Fatalf("Key、Params、Code 应保留：%+v", e)
	}
	if ErrInvalidParams.Msg != "参数错误" || ErrInvalidParams.Key != "errors.10001" {
		t.Fatalf("不应改动预定义错误：%+v", ErrInvalidParams)
	}
}

// 同一个数字码只能定义一次，否则翻译 key 会冲突。
func TestErrorCodesUnique(t *testing.T) {
	seen := map[int]string{}
	for _, e := range Registered() {
		if prev, ok := seen[e.Code]; ok {
			t.Errorf("错误码 %d 重复定义：%q 和 %q", e.Code, prev, e.Msg)
		}
		seen[e.Code] = e.Msg
	}
}

// en-US.json 里的 errors.<code> 都要对应一个还存在的错误码，删除错误码时要一起删翻译。
func TestNoOrphanErrorTranslations(t *testing.T) {
	codes := map[string]bool{}
	for _, e := range Registered() {
		codes[fmt.Sprintf("errors.%d", e.Code)] = true
	}
	for _, k := range i18n.Keys(i18n.EnUS) {
		if len(k) == len("errors.00000") && k[:7] == "errors." && !codes[k] {
			t.Errorf("英文翻译 %s 没有对应的错误码", k)
		}
	}
}
