package response_test

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/pkg/errcode"
	. "video-canvas/internal/pkg/response"
)

// failWith 用给定的 Accept-Language 触发一次 Fail，返回 HTTP 状态码和响应体。
func failWith(t *testing.T, lang string, err error) (int, Body) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/x", func(c *gin.Context) { Fail(c, err) })
	req := httptest.NewRequest(http.MethodGet, "/x", nil)
	if lang != "" {
		req.Header.Set("Accept-Language", lang)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	var body Body
	if e := json.Unmarshal(w.Body.Bytes(), &body); e != nil {
		t.Fatal(e)
	}
	return w.Code, body
}

func TestFailLocalizesPredefinedError(t *testing.T) {
	code, body := failWith(t, "en-US,en;q=0.9", errcode.ErrCanvasConflict)
	if code != http.StatusConflict || body.Code != 30002 {
		t.Fatalf("状态码或错误码被改了：%d %+v", code, body)
	}
	if body.Msg != "This canvas was changed elsewhere. Refresh and try again." {
		t.Fatalf("英文文案不对：%q", body.Msg)
	}

	_, body = failWith(t, "zh-CN", errcode.ErrCanvasConflict)
	if body.Msg != "画布已被修改，请刷新后重试" {
		t.Fatalf("中文文案应保持不变：%q", body.Msg)
	}
}

func TestFailWithoutHeaderKeepsChinese(t *testing.T) {
	_, body := failWith(t, "", errcode.ErrInvalidCredential)
	if body.Msg != "用户名或密码错误" {
		t.Fatalf("不带请求头应返回中文（CLI、脚本保持现状）：%q", body.Msg)
	}
}

func TestFailWithTextAndParams(t *testing.T) {
	err := errcode.ErrAvatarTooLarge.WithText("errors.me.avatarTooLarge", "头像文件不能超过 {{size}}", map[string]any{"size": "2MB"})
	_, body := failWith(t, "en-US", err)
	if body.Msg != "Avatar must be at most 2MB" {
		t.Fatalf("带参数的英文文案不对：%q", body.Msg)
	}
	_, body = failWith(t, "zh-CN", err)
	if body.Msg != "头像文件不能超过 2MB" {
		t.Fatalf("带参数的中文文案不对：%q", body.Msg)
	}
	if body.Code != errcode.ErrAvatarTooLarge.Code {
		t.Fatalf("错误码应保持不变：%d", body.Code)
	}
}

func TestFailLegacyWithMsgIsNotTranslated(t *testing.T) {
	// 迁移期间：WithMsg 给出的文案原样输出，即使请求要英文
	_, body := failWith(t, "en-US", errcode.ErrInvalidParams.WithMsg("offset 不合法"))
	if body.Msg != "offset 不合法" {
		t.Fatalf("WithMsg 应原样输出：%q", body.Msg)
	}
}

func TestFailRuntimeNewIsNotTranslated(t *testing.T) {
	// 运行时用 New 包装的批量任务错误：文案是具体原因，不能被错误码的通用译文覆盖
	_, body := failWith(t, "en-US", errcode.New(30002, "第 3 条：素材不存在", http.StatusConflict))
	if body.Msg != "第 3 条：素材不存在" {
		t.Fatalf("运行时 New 的文案应原样输出：%q", body.Msg)
	}
}

func TestFailWithDataKeepsTranslation(t *testing.T) {
	_, body := failWith(t, "en-US", errcode.ErrCanvasConflict.WithData(map[string]int{"revision": 3}))
	if body.Msg != "This canvas was changed elsewhere. Refresh and try again." {
		t.Fatalf("WithData 不应丢掉翻译：%q", body.Msg)
	}
}

func TestFailInternalErrorLocalized(t *testing.T) {
	code, body := failWith(t, "en-US", errors.New("db down"))
	if code != http.StatusInternalServerError || body.Code != 10000 {
		t.Fatalf("内部错误应返回 10000：%d %+v", code, body)
	}
	if body.Msg != "Internal server error" {
		t.Fatalf("内部错误的英文文案不对：%q", body.Msg)
	}
}
