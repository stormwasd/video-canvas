package handler

import (
	"encoding/json"
	"errors"
	"reflect"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/locales/en"
	"github.com/go-playground/locales/zh"
	ut "github.com/go-playground/universal-translator"
	"github.com/go-playground/validator/v10"
	entrans "github.com/go-playground/validator/v10/translations/en"
	zhtrans "github.com/go-playground/validator/v10/translations/zh"

	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/i18n"
	"video-canvas/internal/pkg/idcodec"
	"video-canvas/internal/pkg/response"
)

// translators 是各语言的 validator 翻译器。
var translators = map[string]ut.Translator{}

// fieldSep 分隔字段标记里的中文 label 和 json 名。validator 会缓存字段名，没法按请求换语言，
// 所以字段名先登记成「label + fieldSep + json 名」这个标记，翻译完再按语言换成真正的字段名。
const fieldSep = "\x1f"

func init() {
	v, ok := binding.Validator.Engine().(*validator.Validate)
	if !ok {
		return
	}
	v.RegisterTagNameFunc(func(f reflect.StructField) string {
		name := strings.SplitN(f.Tag.Get("json"), ",", 2)[0]
		if name == "-" {
			name = ""
		}
		return f.Tag.Get("label") + fieldSep + name
	})
	zhLoc, enLoc := zh.New(), en.New()
	uni := ut.New(zhLoc, zhLoc, enLoc)
	zhT, _ := uni.GetTranslator("zh")
	enT, _ := uni.GetTranslator("en")
	_ = zhtrans.RegisterDefaultTranslations(v, zhT)
	_ = entrans.RegisterDefaultTranslations(v, enT)
	translators[i18n.ZhCN], translators[i18n.EnUS] = zhT, enT
}

// fieldName 把字段标记换成某语言的字段名：中文优先用 label，英文把 json 名的下划线换成空格。
func fieldName(token, locale string) string {
	label, jsonName, ok := strings.Cut(token, fieldSep)
	if !ok {
		return token
	}
	if locale == i18n.ZhCN && label != "" {
		return label
	}
	if jsonName == "" {
		return label
	}
	if locale == i18n.ZhCN {
		return jsonName
	}
	return strings.ReplaceAll(jsonName, "_", " ")
}

// BindJSON 解析 JSON 请求体到 req，失败时按请求语言返回错误提示并返回 false。
func BindJSON(c *gin.Context, req any) bool {
	return bindWith(c, c.ShouldBindJSON(req))
}

// BindQuery 解析 URL 查询参数到 req，行为同 bindJSON。
func BindQuery(c *gin.Context, req any) bool {
	return bindWith(c, c.ShouldBindQuery(req))
}

// bindURI 解析路径参数到 req（字段用 uri 标签），行为同 bindJSON。
func bindURI(c *gin.Context, req any) bool {
	return bindWith(c, c.ShouldBindUri(req))
}

// idURI 是最常见的 /:id 路径参数。
type idURI struct {
	ID uint64 `uri:"id" binding:"required,min=1" label:"id"`
}

// pathID 解析路径参数 :id，非法时直接返回参数错误。
func pathID(c *gin.Context) (uint64, bool) {
	var uri idURI
	if !bindURI(c, &uri) {
		return 0, false
	}
	return uri.ID, true
}

// canvasURI 是画布的 /:id 路径参数，值是十六进制串。
type canvasURI struct {
	ID string `uri:"id" binding:"required" label:"id"`
}

// CanvasPathID 解析画布路径参数 :id 并还原成主键；格式不对按参数错误返回，和不存在的画布区分开。
func CanvasPathID(c *gin.Context) (uint64, bool) {
	var uri canvasURI
	if !bindURI(c, &uri) {
		return 0, false
	}
	id, ok := idcodec.Decode(uri.ID)
	if !ok {
		response.Fail(c, errcode.ErrInvalidParams.WithText("errors.bind.badID", "id 格式错误", nil))
		return 0, false
	}
	return id, true
}

func bindWith(c *gin.Context, err error) bool {
	if err == nil {
		return true
	}
	response.Fail(c, bindErr(err, i18n.FromRequest(c.Request)))
	return false
}

// bindErr 把绑定/校验错误转成按语言渲染的参数错误。
func bindErr(err error, locale string) *errcode.Error {
	var ve validator.ValidationErrors
	if errors.As(err, &ve) {
		trans, ok := translators[locale]
		if !ok {
			trans = translators[i18n.ZhCN]
		}
		if trans != nil {
			sep := "；"
			if locale != i18n.ZhCN {
				sep = "; "
			}
			msgs := make([]string, 0, len(ve))
			for _, fe := range ve {
				// 已按语言翻译好的整句，用 WithMsg 原样输出
				msgs = append(msgs, strings.ReplaceAll(fe.Translate(trans), fe.Field(), fieldName(fe.Field(), locale)))
			}
			return errcode.ErrInvalidParams.WithMsg(strings.Join(msgs, sep))
		}
	}
	var te *json.UnmarshalTypeError
	if errors.As(err, &te) {
		return errcode.ErrInvalidParams.WithText("errors.bind.wrongType", "{{field}} 类型错误", map[string]any{"field": te.Field})
	}
	var ne *strconv.NumError
	if errors.As(err, &ne) {
		return errcode.ErrInvalidParams.WithText("errors.bind.badNumber", "参数格式错误：{{value}}", map[string]any{"value": ne.Num})
	}
	return errcode.ErrInvalidParams.WithText("errors.bind.badFormat", "请求参数格式错误", nil)
}
