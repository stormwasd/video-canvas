package plugin_test

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"

	"video-canvas/internal/provider"
)

const seedance26Model = "doubao-seedance-2-6-261215"

// seedance26Snapshot 模拟比方舟更宽松的自定义模型配置，确保越界用例经过插件本身校验。
func (e *doubaovideoEnv) seedance26Snapshot(baseURL string) *provider.Snapshot {
	snap := e.snapshot(baseURL, "video", seedance26Model)
	caps := &snap.Model.Capabilities
	caps.Refs.Image.Max, caps.Refs.Video.Max, caps.Refs.Audio.Max = 50, 50, 50
	for i := range caps.Params {
		p := &caps.Params[i]
		switch p.Name {
		case "aspect_ratio":
			p.Options = append(p.Options, "Auto", "9:16", "5:4")
		case "resolution":
			p.Options = append(p.Options, "720P", "1080P", "4K", "480p")
		case "duration":
			*p.Max = 31
		}
	}
	return snap
}

// TestDoubaovideoSeedance26Submit 验证参数规范化、文生视频和不同参考模式的实际提交报文。
func TestDoubaovideoSeedance26Submit(t *testing.T) {
	srv, up := doubaovideoServer(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"id":"ark-26"}`))
	})
	env := newDoubaovideoEnv(t)
	snap := env.seedance26Snapshot(srv.URL + "/api/v3")
	for _, tc := range []struct {
		name, op, resolution, ratio, wantRatio string
		duration                               int
		images, videos, audios                 []uint64
		roles                                  []string
	}{
		{"文生视频", "t2v", "720P", "Auto", "adaptive", 4, nil, nil, nil, nil},
		{"首帧", "i2v", "1080P", "9:16", "adaptive", 30, []uint64{1}, nil, nil, []string{"first_frame"}},
		{"首尾帧", "i2v", "4K", "16:9", "adaptive", 5, []uint64{1, 2}, nil, nil, []string{"first_frame", "last_frame"}},
		{"仅参考音频", "omni", "720p", "9:16", "9:16", -1, nil, nil, []uint64{3}, []string{"reference_audio"}},
		{"图声视频混合", "omni", "1080p", "Auto", "adaptive", 10, []uint64{1}, []uint64{2}, []uint64{3},
			[]string{"reference_image", "reference_video", "reference_audio"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := map[string]any{
				"op": tc.op, "prompt": "窗帘随风轻摆", "aspect_ratio": tc.ratio, "resolution": tc.resolution,
				"duration": tc.duration, "generate_audio": false, "images": tc.images, "videos": tc.videos, "audios": tc.audios,
			}
			sub, err := env.exec.Submit(context.Background(), snap, provider.SubmitInput{Task: provider.TaskRef{UserID: 9}, Input: input})
			if err != nil || sub.ProviderTaskID != "ark-26" || sub.Immediate != nil {
				t.Fatalf("提交结果不符：%+v %v", sub, err)
			}
			got := up.last()
			body := got.Body
			if got.Path != "/api/v3/contents/generations/tasks" || body["model"] != seedance26Model || body["resolution"] != strings.ToLower(tc.resolution) ||
				body["ratio"] != tc.wantRatio || body["duration"] != float64(tc.duration) || body["generate_audio"] != false || body["watermark"] != false {
				t.Errorf("视频参数不符：%s %v", got.Path, body)
			}
			if task, ok := body["omni_reference_task_type"]; ok != (tc.op == "omni") || (ok && task != "reference") {
				t.Errorf("只有普通全能参考应明确传 reference：%v", body)
			}
			content, ok := body["content"].([]any)
			if !ok || len(content) != len(tc.roles)+1 {
				t.Fatalf("素材数量或格式不符，期望文字和 %d 份参考素材", len(tc.roles))
			}
			var roles []string
			for i, item := range content {
				part, ok := item.(map[string]any)
				if !ok {
					t.Fatalf("content[%d] 不是对象", i)
				}
				if part["type"] != "text" {
					role, _ := part["role"].(string)
					roles = append(roles, role)
				}
			}
			if !slices.Equal(roles, tc.roles) {
				t.Errorf("素材角色为 %v，期望 %v", roles, tc.roles)
			}
		})
	}
}

// TestDoubaovideoSeedance26Invalid 拦截会改变生成方式或超出方舟限制的参数，不发出 HTTP 请求。
func TestDoubaovideoSeedance26Invalid(t *testing.T) {
	env := newDoubaovideoEnv(t)
	for _, tc := range []struct {
		name, op, field string
		input           map[string]any
	}{
		{"文生视频混图", "t2v", "文生视频", map[string]any{"images": []uint64{1}}},
		{"缺首帧", "i2v", "首帧", nil},
		{"三张帧图", "i2v", "首帧", map[string]any{"images": []uint64{1, 2, 3}}},
		{"首帧混音频", "i2v", "首帧", map[string]any{"images": []uint64{1}, "audios": []uint64{2}}},
		{"全能参考无素材", "omni", "参考素材", nil},
		{"图片过多", "omni", "30", map[string]any{"images": slices.Repeat([]uint64{1}, 31)}},
		{"视频过多", "omni", "10", map[string]any{"videos": slices.Repeat([]uint64{2}, 11)}},
		{"音频过多", "omni", "10", map[string]any{"audios": slices.Repeat([]uint64{3}, 11)}},
		{"不支持的分辨率", "t2v", "分辨率", map[string]any{"resolution": "480p"}},
		{"不支持的比例", "t2v", "画幅", map[string]any{"aspect_ratio": "5:4"}},
		{"时长过短", "t2v", "时长", map[string]any{"duration": 3}},
		{"时长过长", "t2v", "时长", map[string]any{"duration": 31}},
		{"误用编辑", "omni", "reference", map[string]any{"videos": []uint64{2}, "omni_reference_task_type": "edit"}},
		{"误用延长", "omni", "reference", map[string]any{"videos": []uint64{2}, "omni_reference_task_type": "extend"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv, up := doubaovideoServer(t, func(w http.ResponseWriter, _ *http.Request) {
				_, _ = w.Write([]byte(`{"id":"unexpected"}`))
			})
			input := map[string]any{"prompt": "窗帘随风轻摆", "op": tc.op}
			for key, value := range tc.input {
				input[key] = value
			}
			_, err := env.exec.Submit(context.Background(), env.seedance26Snapshot(srv.URL), provider.SubmitInput{
				Task: provider.TaskRef{UserID: 9}, Input: input,
			})
			var pe *provider.Error
			if !errors.As(err, &pe) || pe.Class != provider.ClassTerminal || !strings.Contains(pe.Message, tc.field) || len(up.requests) != 0 {
				t.Fatalf("应在提交前提示 %q，实际 err=%v 请求数=%d", tc.field, err, len(up.requests))
			}
		})
	}
}

// TestDoubaovideoSeedance26Media 验证数量边界和传输方式，备案素材与视频不得转成内联数据。
func TestDoubaovideoSeedance26Media(t *testing.T) {
	srv, up := doubaovideoServer(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"id":"ark-26"}`))
	})
	resolver := &filedResolver{userID: 9, channel: "doubao-video-main", uris: map[uint64]string{1: "asset://portrait"}}
	env := newFiledDoubaovideoEnv(t, resolver)
	snap := env.seedance26Snapshot(srv.URL)
	submit := func(input map[string]any) []any {
		t.Helper()
		_, err := env.exec.Submit(context.Background(), snap, provider.SubmitInput{
			Task: provider.TaskRef{UserID: 9}, Input: input,
		})
		if err != nil {
			t.Fatal(err)
		}
		return up.last().Body["content"].([]any)
	}
	snap.RequiredFiledImageIDs = []uint64{1}
	content := submit(map[string]any{
		"op": "omni", "prompt": "人物走出房间", "images": slices.Repeat([]uint64{1}, 30),
		"videos": slices.Repeat([]uint64{2}, 10), "audios": slices.Repeat([]uint64{3}, 10),
	})
	url := func(index int, kind string) any {
		return content[index].(map[string]any)[kind+"_url"].(map[string]any)["url"]
	}
	if len(content) != 51 || url(1, "image") != "asset://portrait" || url(31, "video") != doubaovideoRefURL || url(41, "audio") != doubaovideoRefURL {
		t.Fatalf("到达参考数量上限时素材缺失或传输格式不符：%v", content)
	}
	snap.RequiredFiledImageIDs = nil
	snap.Channel.Settings = map[string]any{"as": "base64"}
	content = submit(map[string]any{"op": "omni", "prompt": "窗帘随风轻摆", "images": []uint64{2}, "videos": []uint64{3}})
	if url(1, "image") != "data:image/png;base64,Yg==" || url(2, "video") != doubaovideoRefURL {
		t.Fatalf("图片应带 data URL 前缀，视频始终使用 URL：%v", content)
	}
}

// TestDoubaovideoSeedance26Transport 验证运营预览的实际文件引用，旧型号和接入点不套用新版规则。
func TestDoubaovideoSeedance26Transport(t *testing.T) {
	env := newDoubaovideoEnv(t)
	input := map[string]any{
		"op": "omni", "prompt": "窗帘随风轻摆", "images": []uint64{1}, "videos": []uint64{2}, "audios": []uint64{3},
		"aspect_ratio": "Auto", "resolution": "4K", "seed": 42,
	}
	for _, tc := range []struct {
		model, as, wantAs, ratio, resolution string
	}{
		{seedance26Model, "url", "url", "adaptive", "4k"},
		{seedance26Model, "dataUrl", "dataUrl", "adaptive", "4k"},
		{seedance26Model, "base64", "dataUrl", "adaptive", "4k"},
		{"doubao-seedance-2-5-260628", "base64", "base64", "Auto", "4K"},
		{"ep-261215", "base64", "base64", "Auto", "4K"},
	} {
		t.Run(tc.model+"/"+tc.as, func(t *testing.T) {
			snap := env.seedance26Snapshot("https://ark.example.com")
			snap.Model.UpstreamModel = tc.model
			snap.Channel.Settings = map[string]any{"as": tc.as}
			preview, err := env.exec.DryRun(context.Background(), 9, snap, input)
			if err != nil {
				t.Fatal(err)
			}
			body := preview.(map[string]any)["json"].(map[string]any)
			if _, hasSeed := body["seed"]; hasSeed != (tc.model != seedance26Model) ||
				body["ratio"] != tc.ratio || body["resolution"] != tc.resolution {
				t.Fatalf("型号参数不符：%v", body)
			}
			content := body["content"].([]any)
			for i, kind := range []string{"image", "video", "audio"} {
				part := content[i+1].(map[string]any)
				ref := part[kind+"_url"].(map[string]any)["url"].(map[string]any)
				wantAs := tc.wantAs
				if kind == "video" {
					wantAs = "url"
				}
				if ref["as"] != wantAs || ref["__fileRef"] != "input:"+kind+"s.0" || (ref["filed"] == true) != (kind == "image") {
					t.Fatalf("%s 引用不符：%v", kind, ref)
				}
			}
		})
	}
}

// TestDoubaovideoSeedance26Async 验证提交与轮询串联，保留即时和异步参数错误信息。
func TestDoubaovideoSeedance26Async(t *testing.T) {
	env := newDoubaovideoEnv(t)
	srv, up := doubaovideoServer(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v3/contents/generations/tasks":
			_, _ = w.Write([]byte(`{"id":"ark-26"}`))
		case "/api/v3/contents/generations/tasks/ark-26":
			_, _ = w.Write([]byte(`{"status":"succeeded","content":{"video_url":"https://cdn.example.com/ark-26.mp4"}}`))
		case "/api/v3/contents/generations/tasks/mismatch":
			_, _ = w.Write([]byte(`{"status":"failed","error":{"code":"InvalidParameter.TaskTypeMismatch","message":"task type mismatch"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
	snap := env.seedance26Snapshot(srv.URL + "/api/v3")
	task := provider.TaskRef{ID: 1, UserID: 9}
	sub, err := env.exec.Submit(context.Background(), snap, provider.SubmitInput{
		Task: task, Input: map[string]any{"op": "t2v", "prompt": "远山上的晨雾"},
	})
	if err != nil || sub.ProviderTaskID != "ark-26" {
		t.Fatalf("任务提交失败：%+v %v", sub, err)
	}
	if body := up.last().Body; body["ratio"] != "adaptive" || body["resolution"] != "720p" {
		t.Errorf("缺省画幅或分辨率不符：%v", body)
	}
	task.ProviderTaskID = sub.ProviderTaskID
	result, err := env.exec.Query(context.Background(), snap, task)
	if err != nil || result.Status != provider.StatusSucceeded || len(result.Outputs) != 1 ||
		result.Outputs[0].URL != "https://cdn.example.com/ark-26.mp4" || result.Outputs[0].Mime != "video/mp4" {
		t.Fatalf("未正确回填视频：%+v %v", result, err)
	}
	task.ProviderTaskID = "mismatch"
	result, err = env.exec.Query(context.Background(), snap, task)
	if err != nil || result.Status != provider.StatusFailed || result.ErrorClass != provider.ClassTerminal ||
		result.ErrorCode != "InvalidParameter.TaskTypeMismatch" || result.ErrorMessage != "task type mismatch" {
		t.Fatalf("未保留异步失败信息：%+v %v", result, err)
	}
	bad, _ := doubaovideoServer(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":{"code":"InvalidParameter.TaskTypeConstraint","message":"invalid ratio"}}`))
	})
	_, err = env.exec.Submit(context.Background(), env.seedance26Snapshot(bad.URL), provider.SubmitInput{
		Task: provider.TaskRef{UserID: 9}, Input: map[string]any{"op": "omni", "videos": []uint64{2}, "prompt": "远山上的晨雾"},
	})
	var pe *provider.Error
	if !errors.As(err, &pe) || pe.Class != provider.ClassTerminal || pe.Code != "InvalidParameter.TaskTypeConstraint" || pe.Upstream != "invalid ratio" {
		t.Fatalf("未保留上游参数错误：%+v", err)
	}
}
