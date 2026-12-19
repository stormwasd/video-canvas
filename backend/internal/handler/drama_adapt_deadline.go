package handler

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/service"
)

// relaxDramaAdaptWriteDeadline 只放宽转写请求的写超时，给业务超时后的错误响应留出余量。
// ResponseRecorder 等不支持设置 deadline 的 writer 不影响单元测试。
func relaxDramaAdaptWriteDeadline(c *gin.Context) {
	deadline := time.Now().Add(service.DramaAdaptTimeout + 10*time.Second)
	if err := http.NewResponseController(c.Writer).SetWriteDeadline(deadline); err != nil && !errors.Is(err, http.ErrNotSupported) {
		logger.Warn("放宽片段转写写超时失败", zap.Error(err))
	}
}
