package pluginrunner_test

import (
	"encoding/json"
	"strings"
	"testing"

	"video-canvas/internal/provider/pluginrunner"
	"video-canvas/plugins"
)

// 直接调用真实钩子，模拟模型配置比 Flash 协议更宽的情况。
func TestAgnesVideoReferenceLimits(t *testing.T) {
	src, err := plugins.Source("agnes-video")
	if err != nil {
		t.Fatal(err)
	}
	const flash = "agnes-video-2.5-flash"
	for _, tc := range []struct {
		name, model            string
		images, audios, videos int
		wantError              string
	}{
		{"边界数量保留全部素材", flash, 5, 3, 0, ""},
		{"图片过多", flash, 6, 1, 0, "最多 5 张"},
		{"音频过多", flash, 1, 4, 0, "最多 3 段"},
		{"不支持视频", flash, 1, 1, 1, "不支持视频参考"},
		{"只有视频也不能降为文生视频", flash, 0, 0, 1, "不支持视频参考"},
		{"普通型号不受限", "agnes-video-2.5", 6, 4, 1, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := map[string]any{"op": "omni"}
			counts := map[string]int{"images": tc.images, "audios": tc.audios, "videos": tc.videos}
			for kind, n := range counts {
				refs := make([]string, n)
				for i := range refs {
					refs[i] = "ref"
				}
				input[kind] = refs
			}
			arg, err := json.Marshal(map[string]any{"model": map[string]string{"upstreamModel": tc.model}, "input": input})
			if err != nil {
				t.Fatal(err)
			}
			resp := callHook(t, newClient(pluginrunner.Options{}), string(src), "buildSubmitRequest", string(arg))
			if tc.wantError != "" {
				if resp.Error == nil || !strings.Contains(resp.Error.Message, tc.wantError) {
					t.Fatalf("应拒绝构建请求并提示 %q，实际错误 %v", tc.wantError, resp.Error)
				}
				return
			}
			if resp.Error != nil {
				t.Fatal(resp.Error)
			}
			var req struct {
				JSON struct{ Images, Audios, Videos []any } `json:"json"`
			}
			if err := json.Unmarshal(resp.Result, &req); err != nil {
				t.Fatal(err)
			}
			if len(req.JSON.Images) != tc.images || len(req.JSON.Audios) != tc.audios || len(req.JSON.Videos) != tc.videos {
				t.Fatalf("素材数量变化：%s", resp.Result)
			}
		})
	}
}
