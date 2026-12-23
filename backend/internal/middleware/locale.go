package middleware

import (
	"github.com/gin-gonic/gin"

	"video-canvas/internal/pkg/i18n"
)

// Locale 按 Accept-Language 解析请求语言并写进 request context，service 层用 i18n.FromContext 读取。
// 没带请求头时是中文，CLI、脚本的行为不变。
func Locale() gin.HandlerFunc {
	return func(c *gin.Context) {
		loc := i18n.ResolveLocale(c.GetHeader("Accept-Language"))
		c.Request = c.Request.WithContext(i18n.WithLocale(c.Request.Context(), loc))
		c.Next()
	}
}
