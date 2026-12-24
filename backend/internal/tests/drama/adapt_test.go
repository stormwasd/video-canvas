package drama_test

import (
	"strings"
	"testing"

	"video-canvas/internal/drama"
)

const adaptSource = "【场景】@[垂钓台](n_scene)\n【角色】@[林阳](n_lin)、@[刘峰](n_liu)\n【时间轴】0-5秒：中景，@[林阳](n_lin)按住石碑。5-9秒：近景，@[刘峰](n_liu)嗤笑。"

func TestAdaptFormatSupported(t *testing.T) {
	for format, want := range map[string]bool{"h3": true, "generic": true, "seedance": false, "": false, "sora": false} {
		if got := drama.AdaptFormatSupported(format); got != want {
			t.Fatalf("format=%q got %v", format, got)
		}
	}
}

func TestSourceHash(t *testing.T) {
	// 与前端 Web Crypto 的 SHA-256(UTF-8) 小写 hex 一致
	if got := drama.SourceHash("abc"); got != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" {
		t.Fatalf("hash=%s", got)
	}
	if drama.SourceHash("原稿") == drama.SourceHash("原稿 ") {
		t.Fatal("内容不同指纹应不同")
	}
}

func TestAdaptPrompt(t *testing.T) {
	for _, tc := range []struct{ format, mark string }{
		{"h3", "integrated_multimodal_description"},
		{"generic", "起止秒数"},
	} {
		prompt, err := drama.AdaptPrompt(tc.format, drama.AdaptInput{Source: adaptSource, Seconds: 9, Ratio: "9:16", Style: "真人都市电影"})
		if err != nil {
			t.Fatal(err)
		}
		for _, want := range []string{tc.mark, `"source_prompt"`, `"seconds":9`, `"required":["prompt"]`, "@[名称](node_id)", "n_lin"} {
			if !strings.Contains(prompt, want) {
				t.Fatalf("%s 转写提示词缺少 %q", tc.format, want)
			}
		}
	}
	if _, err := drama.AdaptPrompt("seedance", drama.AdaptInput{Source: adaptSource, Seconds: 9}); err == nil {
		t.Fatal("seedance 不需要转写，应报错")
	}
}

// H3 按这次的生成方式选写法：全参考写六段，文生写三字段；引用带上类型、有没有图和声音。
func TestAdaptPromptH3Mode(t *testing.T) {
	in := drama.AdaptInput{Source: adaptSource, Seconds: 9, Mode: drama.AdaptModeReference, Refs: []drama.AdaptAsset{
		{NodeID: "n_lin", Type: "character", Image: true, Voice: true},
		{NodeID: "n_other", Type: "prop", Image: true},
	}}
	prompt, err := drama.AdaptPrompt("h3", in)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`"mode":"reference"`, "subject_definitions", "retention_analysis", "[reference generation",
		`{"node_id":"n_lin","name":"林阳","type":"character","image":true,"voice":true}`,
		// 没给提示的引用按有参考图处理
		`{"node_id":"n_scene","name":"垂钓台","image":true,"voice":false}`,
	} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("全参考转写提示词缺少 %q", want)
		}
	}
	if strings.Contains(prompt, "n_other") {
		t.Fatal("原稿没有的引用不该交给模型")
	}
	text, err := drama.AdaptPrompt("h3", drama.AdaptInput{Source: adaptSource, Seconds: 9, Mode: drama.AdaptModeText})
	if err != nil || !strings.Contains(text, `"mode":"text"`) {
		t.Fatalf("文生写法应标明 mode：%v", err)
	}
}

func TestAdaptResolvedMode(t *testing.T) {
	for _, tc := range []struct {
		name string
		in   drama.AdaptInput
		want string
	}{
		{"指定全参考", drama.AdaptInput{Source: "无引用", Mode: "reference"}, "reference"},
		{"指定文生", drama.AdaptInput{Source: adaptSource, Mode: "text"}, "text"},
		{"没指定有引用", drama.AdaptInput{Source: adaptSource}, "reference"},
		{"没指定无引用", drama.AdaptInput{Source: "0-5秒：空镜。"}, "text"},
	} {
		if got := tc.in.ResolvedMode(); got != tc.want {
			t.Fatalf("%s：got %q", tc.name, got)
		}
	}
}

// 转写不能把原稿【限制】栏（无字幕、无背景音乐）丢掉；H3 没有配乐按官方写 N/A。
func TestAdaptPromptKeepsLimits(t *testing.T) {
	for _, tc := range []struct {
		format string
		wants  []string
	}{
		{"h3", []string{"No subtitles", "`N/A`"}},
		{"generic", []string{"【限制】", "无字幕", "无背景音乐"}},
	} {
		prompt, err := drama.AdaptPrompt(tc.format, drama.AdaptInput{Source: adaptSource, Seconds: 9, Ratio: "9:16", Style: "真人都市电影"})
		if err != nil {
			t.Fatal(err)
		}
		for _, want := range tc.wants {
			if !strings.Contains(prompt, want) {
				t.Fatalf("%s 转写提示词缺少 %q", tc.format, want)
			}
		}
	}
	h3, _ := drama.AdaptPrompt("h3", drama.AdaptInput{Source: adaptSource, Seconds: 9})
	if strings.Contains(h3, "No non-diegetic music") {
		t.Fatal("官方没有配乐写 N/A，不写 No non-diegetic music")
	}
	for _, want := range []string{"Eyeline Match", "seated directly on the bare stone floor"} {
		if !strings.Contains(h3, want) {
			t.Fatalf("H3 转写提示词应包含视线对齐与坐地姿态锁死约束 %q", want)
		}
	}
}

func TestDecodeAdaptOutput(t *testing.T) {
	out, err := drama.DecodeOutput("adapt", []byte(`{"prompt":"转写稿"}`))
	if err != nil || out.(drama.AdaptOutput).Prompt != "转写稿" {
		t.Fatalf("out=%v err=%v", out, err)
	}
	for _, bad := range []string{`{"prompt":""}`, `{"prompt":"x","extra":1}`, `{}`} {
		if _, err := drama.DecodeOutput("adapt", []byte(bad)); err == nil {
			t.Fatalf("应拒绝 %s", bad)
		}
	}
}

// h3Reference 是一份合格的全参考六段稿：引用只出现在 subject_definitions，正文用 <Subject N>。
const h3Reference = `subject_definitions:
<Subject 1> is the lakeside fishing platform in @[垂钓台](n_scene), with weathered planks and a stone stele.
<Subject 2> is the young man in @[林阳](n_lin), with short black hair and a grey jacket.
<Subject 3> is the older man in @[刘峰](n_liu), with a shaved head and a black coat.

summary:
[reference generation] <Subject 2> presses the stele on <Subject 1> while <Subject 3> sneers.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - the planks and stele are retained.
<Subject 2> (appears in [Shot 1]): fully_preserved - his face, hair and jacket are retained.
<Subject 3> (appears in [Shot 2]): fully_preserved - his face and coat are retained.

detailed_description:
The target video is live-action with cool dusk light.
[Shot 1] A medium shot frames <Subject 2> pressing the stele on <Subject 1>.
[Shot 2] At 00:05.000, the shot cuts to a close-up of <Subject 3> (S1), who says: <d>[Chinese] 就凭你？</d>

overall_soundscape:
Water laps against the planks.

non_diegetic_music:
N/A`

func TestValidateAdapt(t *testing.T) {
	h3 := "integrated_multimodal_description: [Shot 1] @[垂钓台](n_scene), @[林阳](n_lin) presses the stele. [Shot 2] At 00:05.000, the camera cuts to @[刘峰](n_liu).\n\noverall_soundscape: hum.\n\nnon_diegetic_music: N/A"
	generic := "@[垂钓台](n_scene) 0-5秒：中景，@[林阳](n_lin)按住石碑。5-9秒：近景，@[刘峰](n_liu)嗤笑。"
	text := drama.AdaptInput{Source: adaptSource, Seconds: 9, Mode: drama.AdaptModeText}
	ref := drama.AdaptInput{Source: adaptSource, Seconds: 9}
	for _, tc := range []struct {
		name, format string
		in           drama.AdaptInput
		out          string
		ok           bool
	}{
		{"h3 文生合格", "h3", text, h3, true},
		{"h3 全参考合格", "h3", ref, h3Reference, true},
		{"通用合格", "generic", ref, generic, true},
		{"空稿", "generic", ref, "  ", false},
		{"丢了引用", "generic", ref, strings.Replace(generic, "@[刘峰](n_liu)", "刘峰", 1), false},
		{"编造引用", "generic", ref, generic + "@[路人](n_x)", false},
		{"h3 文生缺字段", "h3", text, strings.Replace(h3, "overall_soundscape", "soundscape", 1), false},
		{"h3 文生带参考标签", "h3", text, strings.Replace(h3, "presses", "in <Subject 1> presses", 1), false},
		{"切点超时长", "h3", text, strings.Replace(h3, "At 00:05.000", "At 00:12.000", 1), false},
		{"时间轴超时长", "generic", ref, strings.Replace(generic, "5-9秒", "5-12秒", 1), false},
		{"全参考写成三字段", "h3", ref, h3, false},
		{"全参考缺段", "h3", ref, strings.Replace(h3Reference, "retention_analysis:", "retention:", 1), false},
		{"全参考段落顺序错", "h3", ref, strings.NewReplacer("overall_soundscape:", "non_diegetic_music:", "non_diegetic_music:", "overall_soundscape:").Replace(h3Reference), false},
		{"全参考自写素材编号", "h3", ref, strings.Replace(h3Reference, "in @[垂钓台](n_scene)", "in @[垂钓台](n_scene) and <Picture 1>", 1), false},
		{"引用写进正文", "h3", ref, strings.Replace(h3Reference, "pressing the stele", "pressing @[垂钓台](n_scene)", 1), false},
		{"用了没定义的主体", "h3", ref, strings.Replace(h3Reference, "close-up of <Subject 3>", "close-up of <Subject 4>", 1), false},
		{"主体编号不连续", "h3", ref, strings.ReplaceAll(h3Reference, "<Subject 3>", "<Subject 5>"), false},
		{"summary 缺任务类型", "h3", ref, strings.Replace(h3Reference, "[reference generation] ", "", 1), false},
		{"全参考切点超时长", "h3", ref, strings.Replace(h3Reference, "At 00:05.000", "At 00:12.000", 1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := drama.ValidateAdapt(tc.format, tc.in, tc.out)
			if (err == nil) != tc.ok {
				t.Fatalf("err=%v", err)
			}
		})
	}
}

// 只有声音的引用（旁白）可以在 retention_analysis 里再写一次，提交时同样换成 <Audio N>。
func TestValidateAdaptVoiceOnlyRef(t *testing.T) {
	source := adaptSource + "\n【旁白】@[旁白](n_vo)"
	out := strings.Replace(h3Reference, "\n\nsummary:", "\n@[旁白](n_vo) is the voice-timbre reference for the narrator (S2).\n\nsummary:", 1)
	out = strings.Replace(out, "\n\ndetailed_description:", "\n@[旁白](n_vo): reference - only the narrator's timbre is followed.\n\ndetailed_description:", 1)
	in := drama.AdaptInput{Source: source, Seconds: 9, Refs: []drama.AdaptAsset{{NodeID: "n_vo", Type: "audio", Voice: true}}}
	if err := drama.ValidateAdapt("h3", in, out); err != nil {
		t.Fatal(err)
	}
}

// 镜头切点时间在两种写法里都由校验退回：漏写时视频照样切镜，但切在哪里不受控制（规则细节见 h3format.CheckShotTimes 的测试）。
func TestValidateAdaptH3ShotTimes(t *testing.T) {
	text := drama.AdaptInput{Source: adaptSource, Seconds: 9, Mode: drama.AdaptModeText}
	ref := drama.AdaptInput{Source: adaptSource, Seconds: 9}
	h3 := "integrated_multimodal_description: [Shot 1] @[垂钓台](n_scene), @[林阳](n_lin) presses the stele. [Shot 2] At 00:05.000, the camera cuts to @[刘峰](n_liu).\n\noverall_soundscape: hum.\n\nnon_diegetic_music: N/A"
	for _, tc := range []struct {
		name string
		in   drama.AdaptInput
		out  string
	}{
		{"文生漏写切点", text, strings.Replace(h3, "[Shot 2] At 00:05.000, the camera cuts", "[Shot 2] The camera cuts", 1)},
		{"全参考漏写切点", ref, strings.Replace(h3Reference, "[Shot 2] At 00:05.000, the shot cuts", "[Shot 2] The shot cuts", 1)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := drama.ValidateAdapt("h3", tc.in, tc.out); err == nil {
				t.Fatal("漏写切点时间应退回重写")
			}
		})
	}
}

// 代码只校验提示词「校验规则」里写了的条目：切点时间这一条要出现在 adapt_h3.md 的校验规则里，模型重写时知道要满足什么。
func TestAdaptH3RulesListShotTimes(t *testing.T) {
	prompt, err := drama.AdaptPrompt("h3", drama.AdaptInput{Source: adaptSource, Seconds: 9, Ratio: "9:16", Style: "真人都市电影"})
	if err != nil {
		t.Fatal(err)
	}
	at := strings.Index(prompt, "## 校验规则")
	if at < 0 {
		t.Fatal("提示词缺少校验规则一节")
	}
	rules := prompt[at:]
	for _, word := range []string{"[Shot 2]", "At MM:SS.mmm", "严格递增"} {
		if !strings.Contains(rules, word) {
			t.Fatalf("校验规则缺少切点时间这一条（%s）", word)
		}
	}
}

func TestAdaptPromptPreservesAssetAppearance(t *testing.T) {
	in := drama.AdaptInput{
		Source:  "在 @[灵堂](n_hall) 里，@[周芸](n_zy) 护住遗嘱。",
		Seconds: 6,
		Ratio:   "9:16",
		Mode:    drama.AdaptModeReference,
		Refs: []drama.AdaptAsset{
			{NodeID: "n_zy", Type: "character", Image: true, Voice: true, Appearance: "穿深灰朴素便装外罩浅灰护工罩衣，内搭素色长袖"},
		},
	}
	got, err := drama.AdaptPrompt(drama.PromptFormatH3, in)
	if err != nil {
		t.Fatalf("AdaptPrompt failed: %v", err)
	}
	if !strings.Contains(got, "外罩浅灰护工罩衣") {
		t.Fatalf("expected asset appearance to be injected into adapt prompt")
	}
	if !strings.Contains(got, "严禁脑补换装") {
		t.Fatalf("expected anti-wardrobe-hallucination rule in adapt_h3 prompt")
	}
}
