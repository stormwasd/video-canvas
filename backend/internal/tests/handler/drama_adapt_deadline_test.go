package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/drama"
	"video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/service"
	"video-canvas/internal/service/dramasegmentfake"
)

type slowAdapt struct{}

func (slowAdapt) AdaptSegment(ctx context.Context, _ *model.DramaProject, _ string, _ drama.AdaptInput) (string, int, string, error) {
	select {
	case <-ctx.Done():
		return "", 0, "", ctx.Err()
	case <-time.After(150 * time.Millisecond):
		return "generic prompt", 0, "test-model", nil
	}
}

// 真实HTTP连接：全局写超时比转写更短，专用路由仍必须把最终响应交给浏览器。
func TestDramaAdaptExtendsHTTPWriteDeadline(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := dramasegmentfake.New()
	svc := service.NewDramaSegmentService(service.DramaSegmentDeps{Repo: repo, Tasks: repo, Assets: repo, Broadcaster: repo, Adapter: slowAdapt{}})
	ep, err := svc.Create(context.Background(), 1, 7, 1, &model.CreateDramaSegmentReq{Prompt: "test prompt"})
	if err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set(middleware.CtxUserIDKey, uint(1)); c.Next() })
	r.POST("/drama-segments/:sid/adapt", handler.NewDramaSegmentHandler(svc).Adapt)
	server := httptest.NewUnstartedServer(r)
	server.Config.WriteTimeout = 30 * time.Millisecond
	server.Start()
	defer server.Close()
	client := server.Client()
	client.Timeout = 3 * time.Second
	resp, err := client.Post(server.URL+"/drama-segments/"+idcodec.Encode(uint64(ep.ID))+"/adapt", "application/json", strings.NewReader(`{"format":"generic","revision":1}`))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var body struct {
		Code int `json:"code"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusOK || body.Code != 0 {
		t.Fatalf("转写响应丢失：status=%d code=%d", resp.StatusCode, body.Code)
	}
}
