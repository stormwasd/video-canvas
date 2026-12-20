package drama

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"strconv"

	"video-canvas/internal/h3format"
)

// AdaptAsset 是原稿里引用到的资产：节点 id、名字，以及这次提交时它带不带参考图、参考音频（前端按当前素材算好）。
// 转写不改资产事实；H3 全参考写法据此决定它定义成 <Subject N> 还是声音参考。
type AdaptAsset struct {
	NodeID string `json:"node_id"`
	Name   string `json:"name"`
	// Type 是片场资产类型：character / scene / prop / audio，不知道为空
	Type  string `json:"type,omitempty"`
	Image bool   `json:"image"`
	Voice bool   `json:"voice"`
	// Appearance 是资产卡里的权威造型/服装/空间设定，供转写锁定外观、防止大模型按场景氛围脑补换装
	Appearance string `json:"appearance,omitempty"`
}

// H3 的两种写法（官方 h3-prompt-writing）：带参考素材走全参考六段式，一个参考素材都没有走文生三字段。
const (
	AdaptModeReference = "reference"
	AdaptModeText      = "text"
)

// AdaptInput 是转写一个片段所需的全部输入；引用的资产从原稿里解析，Refs 只补充提交时的素材情况。
type AdaptInput struct {
	Source  string
	Seconds int
	Ratio   string
	Style   string
	// Mode 是 H3 写法：reference / text；空串按原稿有没有引用推断
	Mode string
	// Refs 是前端给的引用提示（只用 NodeID、Type、Image、Voice），原稿里没有的忽略
	Refs            []AdaptAsset
	ValidationError string
}

// ResolvedMode 是这次转写用的 H3 写法：前端指定了就用它；没指定时原稿有引用按全参考，没有按文生。
func (in AdaptInput) ResolvedMode() string {
	if in.Mode == AdaptModeReference || in.Mode == AdaptModeText {
		return in.Mode
	}
	if len(PromptAssets(in.Source)) > 0 {
		return AdaptModeReference
	}
	return AdaptModeText
}

// adaptAssets 是交给模型的引用清单：按原稿出现顺序，合上前端的提示；没有提示的引用按有参考图、没有声音处理。
func (in AdaptInput) adaptAssets() []AdaptAsset {
	hints := map[string]AdaptAsset{}
	for _, h := range in.Refs {
		hints[h.NodeID] = h
	}
	out := PromptAssets(in.Source)
	for i, a := range out {
		h, ok := hints[a.NodeID]
		if !ok {
			out[i].Image = true
			continue
		}
		out[i].Type, out[i].Image, out[i].Voice, out[i].Appearance = h.Type, h.Image, h.Voice, h.Appearance
	}
	return out
}

// AdaptOutput 是转写结果，只有一份目标平台写法的提示词。
type AdaptOutput struct {
	Prompt string `json:"prompt"`
}

// Validate 拒绝空提示词；引用与时间轴依赖原稿和时长，由 ValidateAdapt 校验。
func (o AdaptOutput) Validate() error {
	if !nonemptyText(o.Prompt) {
		return invalidOutput("prompt 不能为空")
	}
	return nil
}

// AdaptFormatSupported 只有通用和 H3 需要转写；Seedance 就是原稿本身。
func AdaptFormatSupported(format string) bool {
	return format == PromptFormatGeneric || format == PromptFormatH3
}

// SourceHash 是原稿全文 UTF-8 的 SHA-256 小写 hex，和前端 Web Crypto 算法一致，用来判断转写稿是否过期。
func SourceHash(prompt string) string {
	sum := sha256.Sum256([]byte(prompt))
	return hex.EncodeToString(sum[:])
}

// AdaptPrompt 拼出转写某个片段的完整提示词；不支持的格式返回错误。
func AdaptPrompt(format string, in AdaptInput) (string, error) {
	if !AdaptFormatSupported(format) {
		return "", errors.New("不支持转写为这种格式：" + format)
	}
	vars := map[string]any{
		"source_prompt": in.Source,
		"seconds":       in.Seconds,
		"assets":        in.adaptAssets(),
		"ratio":         in.Ratio,
		"style":         in.Style,
	}
	if format == PromptFormatH3 {
		vars["mode"] = in.ResolvedMode()
	}
	if in.ValidationError != "" {
		vars["validation_error"] = in.ValidationError
	}
	return Prompt("adapt_"+format, vars)
}

// PromptAssets 按出现顺序列出提示词里的 `@[名](节点id)` 引用，同一节点只列一次。
func PromptAssets(prompt string) []AdaptAsset {
	out := []AdaptAsset{}
	seen := map[string]bool{}
	for _, m := range storyboardMention.FindAllStringSubmatch(prompt, -1) {
		if seen[m[2]] {
			continue
		}
		seen[m[2]] = true
		out = append(out, AdaptAsset{NodeID: m[2], Name: m[1]})
	}
	return out
}

// h3MediaLabel 是素材编号标签：提交时才知道编号，转写稿里不许写
var h3MediaLabel = regexp.MustCompile(`<(Picture|Video|Audio) \d+>`)

// ValidateAdapt 检查转写稿：非空；原稿的每个引用至少保留一次、不出现原稿没有的引用（参考图靠引用挂载，丢了或编了都会错）；
// H3 按写法检查结构（见 validateH3Reference / validateH3Text）和镜头切点时间（h3format.CheckShotTimes）；时间轴不超过片段时长。
// 每一项都对应 adapt_h3.md「校验规则」里的条目，新增校验时两边一起改。返回的错误会作为 validation_error 交给模型重写一次。
func ValidateAdapt(format string, in AdaptInput, adapted string) error {
	if !nonemptyText(adapted) {
		return invalidOutput("prompt 不能为空")
	}
	want := map[string]string{}
	for _, a := range PromptAssets(in.Source) {
		want[a.NodeID] = a.Name
	}
	got := map[string]bool{}
	for _, a := range PromptAssets(adapted) {
		if _, ok := want[a.NodeID]; !ok {
			return invalidOutput("出现了原稿没有的引用 @[" + a.Name + "](" + a.NodeID + ")，只能使用原稿里的引用")
		}
		got[a.NodeID] = true
	}
	for id, name := range want {
		if !got[id] {
			return invalidOutput("丢了原稿里的引用 @[" + name + "](" + id + ")，每个引用都要原样保留至少一次")
		}
	}
	if format == PromptFormatH3 {
		check := validateH3Text
		if in.ResolvedMode() == AdaptModeReference {
			check = validateH3Reference
		}
		if err := check(adapted); err != nil {
			return err
		}
		if err := h3format.CheckShotTimes(adapted, in.Seconds); err != nil {
			return invalidOutput(err.Error())
		}
	}
	if end, over := timelineOverrun(adapted, in.Seconds); over {
		return invalidOutput("时间轴写到" + strconv.FormatFloat(end, 'f', -1, 64) + "秒，超过片段时长" + strconv.Itoa(in.Seconds) + "秒")
	}
	return nil
}

// validateH3Text 是文生写法：官方结构（三个字段齐全、不出现参考标签，见 h3format.CheckText）。
func validateH3Text(out string) error {
	if err := h3format.CheckText(out); err != nil {
		return invalidOutput(err.Error() + "；资产引用照写 @[名称](node_id)")
	}
	return nil
}

// validateH3Reference 是全参考写法：先查官方结构（六段、<Subject N> 定义与编号、summary 任务类型，见 h3format.CheckReference），
// 再查转写稿自己的约定：不写素材编号（提交时按实际素材填）；引用只出现在 subject_definitions
// （只有声音的引用还可以出现在 retention_analysis），且每个都在 subject_definitions 里出现。
func validateH3Reference(out string) error {
	if err := h3format.CheckReference(out); err != nil {
		return invalidOutput(err.Error())
	}
	if m := h3MediaLabel.FindString(out); m != "" {
		return invalidOutput("不要写 " + m + "：素材编号在提交时按实际素材自动填入，参考来源写 @[名称](node_id)")
	}
	defStart, defEnd := h3format.Span(out, "subject_definitions")
	retStart, retEnd := h3format.Span(out, "retention_analysis")
	defined := map[string]bool{}
	for _, loc := range storyboardMention.FindAllStringSubmatchIndex(out, -1) {
		at, id, name := loc[0], out[loc[4]:loc[5]], out[loc[2]:loc[3]]
		switch {
		case at >= defStart && at < defEnd:
			defined[id] = true
		case at >= retStart && at < retEnd:
		default:
			return invalidOutput("引用 @[" + name + "](" + id + ") 只能写在 subject_definitions 里作为参考来源，正文里用对应的 <Subject N>")
		}
	}
	for _, a := range PromptAssets(out) {
		if !defined[a.NodeID] {
			return invalidOutput("引用 @[" + a.Name + "](" + a.NodeID + ") 要在 subject_definitions 里定义")
		}
	}
	return nil
}
