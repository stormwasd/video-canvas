package middleware_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/middleware"
	"video-canvas/internal/pkg/i18n"
)

func TestLocaleWritesContext(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cases := map[string]string{"": i18n.ZhCN, "en-US": i18n.EnUS, "zh-TW": i18n.ZhCN, "ja": i18n.EnUS}
	for header, want := range cases {
		r := gin.New()
		r.Use(middleware.Locale())
		var got string
		r.GET("/x", func(c *gin.Context) { got = i18n.FromContext(c.Request.Context()) })
		req := httptest.NewRequest(http.MethodGet, "/x", nil)
		if header != "" {
			req.Header.Set("Accept-Language", header)
		}
		r.ServeHTTP(httptest.NewRecorder(), req)
		if got != want {
			t.Errorf("Accept-Language=%q：context 里是 %q，期望 %q", header, got, want)
		}
	}
}
