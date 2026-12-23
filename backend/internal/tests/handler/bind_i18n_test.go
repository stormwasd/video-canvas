package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	. "video-canvas/internal/handler"
	"video-canvas/internal/pkg/response"
)

type bindI18nReq struct {
	NewPassword string `json:"new_password" binding:"required" label:"新密码"`
	Nickname    string `json:"nickname" binding:"max=3" label:"昵称"`
	Count       int    `json:"count"`
}

// bindMsg 用给定语言提交 body 到一个只做 BindJSON 的路由，返回错误文案。
func bindMsg(t *testing.T, lang, body string) string {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/x", func(c *gin.Context) {
		var req bindI18nReq
		if BindJSON(c, &req) {
			c.Status(http.StatusNoContent)
		}
	})
	req := httptest.NewRequest(http.MethodPost, "/x", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if lang != "" {
		req.Header.Set("Accept-Language", lang)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("期望 400，实际 %d：%s", w.Code, w.Body.String())
	}
	var b response.Body
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	if b.Code != 10001 {
		t.Fatalf("期望参数错误 10001，实际 %d", b.Code)
	}
	return b.Msg
}

func TestBindValidationChinese(t *testing.T) {
	msg := bindMsg(t, "zh-CN", `{"nickname":"abcd"}`)
	if !strings.Contains(msg, "新密码为必填字段") || !strings.Contains(msg, "昵称长度不能超过3个字符") {
		t.Fatalf("中文校验文案不对：%q", msg)
	}
	if strings.ContainsRune(msg, 0) || strings.Contains(msg, "new_password") {
		t.Fatalf("中文文案里不应出现内部字段标记或 json 名：%q", msg)
	}
	// 不带请求头与现在一样是中文
	if got := bindMsg(t, "", `{}`); !strings.Contains(got, "新密码为必填字段") {
		t.Fatalf("不带请求头应为中文：%q", got)
	}
}

func TestBindValidationEnglish(t *testing.T) {
	msg := bindMsg(t, "en-US", `{"nickname":"abcd"}`)
	if !strings.Contains(msg, "new password is a required field") {
		t.Fatalf("英文必填文案不对：%q", msg)
	}
	if !strings.Contains(msg, "nickname must be a maximum of 3 characters in length") {
		t.Fatalf("英文长度文案不对：%q", msg)
	}
	if strings.ContainsAny(msg, "新密码昵称") || strings.ContainsRune(msg, 0) {
		t.Fatalf("英文文案里不应有中文或内部标记：%q", msg)
	}
}

func TestBindTypeErrorLocalized(t *testing.T) {
	if got := bindMsg(t, "en-US", `{"new_password":"x","count":"abc"}`); got != "count has the wrong type" {
		t.Fatalf("英文类型错误文案不对：%q", got)
	}
	if got := bindMsg(t, "zh-CN", `{"new_password":"x","count":"abc"}`); got != "count 类型错误" {
		t.Fatalf("中文类型错误文案应保持不变：%q", got)
	}
	if got := bindMsg(t, "en-US", `{bad json`); got != "Invalid request format" {
		t.Fatalf("英文格式错误文案不对：%q", got)
	}
}
