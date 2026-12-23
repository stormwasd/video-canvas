package errcode

import (
	"fmt"
	"net/http"

	"video-canvas/internal/pkg/i18n"
)

// Error 是业务错误：Code 返回给前端，status 决定 HTTP 状态码。
//
// 多语言：Msg 是中文源文案；Key 不为空时，response.Fail 按请求语言用 i18n.T(locale, Key, Msg, Params) 渲染，
// Key 为空时 Msg 原样输出（运行时 New 出来的错误、迁移期间的 WithMsg）。
type Error struct {
	Code   int
	Msg    string
	Key    string
	Params map[string]any
	status int
	Data   any
}

// New 构造一个运行时错误：文案原样输出、不翻译（比如把上游或批量任务返回的具体原因包成错误）。
// 预定义的错误码请写在本文件里并用 def，才会登记翻译。
func New(code int, msg string, status int) *Error {
	return &Error{Code: code, Msg: msg, status: status}
}

// registry 是本文件预定义的全部错误码，测试据此检查每条都有英文翻译。
var registry []*Error

// def 定义一条预定义错误码：翻译 key 固定为 errors.<code>，英文写在 internal/pkg/i18n/locales/en-US.json。
func def(code int, msg string, status int) *Error {
	e := &Error{Code: code, Msg: msg, Key: fmt.Sprintf("errors.%d", code), status: status}
	registry = append(registry, e)
	return e
}

// Registered 返回全部预定义错误码的副本。
func Registered() []Error {
	out := make([]Error, len(registry))
	for i, e := range registry {
		out[i] = *e
	}
	return out
}

func (e *Error) Error() string {
	return fmt.Sprintf("code=%d msg=%s", e.Code, e.Msg)
}

func (e *Error) HTTPStatus() int { return e.status }

// WithMsg 返回一个替换了提示文案的副本，不修改预定义的错误。文案原样输出、不翻译；
// 新代码请用 WithText，已迁移国际化的包禁止给 WithMsg 传中文字面量。
func (e *Error) WithMsg(msg string) *Error {
	return &Error{Code: e.Code, Msg: msg, status: e.status, Data: e.Data}
}

// WithText 返回一个换成可翻译文案的副本：key 是翻译 key（英文写在 en-US.json），zh 是中文源文案，
// 文案里的 {{name}} 由 params 填充。Msg 存的是填好参数的中文，日志和 Error() 里读到的是完整的一句话。
func (e *Error) WithText(key, zh string, params map[string]any) *Error {
	return &Error{Code: e.Code, Msg: i18n.Fill(zh, params), Key: key, Params: params, status: e.status, Data: e.Data}
}

// WithData 返回一个带结构化业务数据的错误副本，供 response.Fail 原样放进 data。
func (e *Error) WithData(data any) *Error {
	return &Error{Code: e.Code, Msg: e.Msg, Key: e.Key, Params: e.Params, status: e.status, Data: data}
}

// 通用错误 1xxxx
var (
	ErrInternal      = def(10000, "服务内部错误", http.StatusInternalServerError)
	ErrInvalidParams = def(10001, "参数错误", http.StatusBadRequest)
	ErrNotFound      = def(10002, "资源不存在", http.StatusNotFound)
	ErrUnauthorized  = def(10003, "未登录或登录已过期", http.StatusUnauthorized)
	ErrForbidden     = def(10004, "没有权限", http.StatusForbidden)
	ErrTooManyReqs   = def(10005, "请求过于频繁", http.StatusTooManyRequests)
	ErrTokenExpired  = def(10006, "登录已过期，请重新登录", http.StatusUnauthorized)
)

// 用户模块 2xxxx
var (
	ErrUserNotFound      = def(20001, "用户不存在", http.StatusNotFound)
	ErrUserExists        = def(20002, "用户名已存在", http.StatusConflict)
	ErrInvalidCredential = def(20003, "用户名或密码错误", http.StatusUnauthorized)
)

// 画布模块 3xxxx
var (
	ErrCanvasNotFound              = def(30001, "画布不存在", http.StatusNotFound)
	ErrCanvasConflict              = def(30002, "画布已被修改，请刷新后重试", http.StatusConflict)
	ErrCanvasDeliveryBusy          = def(30009, "画布还有任务或交付进行中，请稍后重试", http.StatusConflict)
	ErrCanvasCollaborationActive   = def(30010, "画布正在协作，请使用实时协作入口", http.StatusConflict)
	ErrCanvasCollaborationSession  = def(30018, "协作会话已变更，请重新打开画布", http.StatusConflict)
	ErrCanvasCollaborationDisabled = def(30019, "此站点尚未开启画布协作内测", http.StatusForbidden)
	ErrCanvasPayload               = def(30003, "画布内容必须是 JSON 对象", http.StatusBadRequest)
	ErrCanvasNoChange              = def(30004, "title 和 payload_json 至少传一个", http.StatusBadRequest)
	// 画布导入：具体原因用 WithMsg 给出
	ErrCanvasImportInvalid  = def(30005, "导入文件格式不对", http.StatusBadRequest)
	ErrCanvasImportTooNew   = def(30006, "导入文件来自更新版本，请升级后再导入", http.StatusBadRequest)
	ErrCanvasImportTooLarge = def(30007, "导入文件或素材数量超限", http.StatusRequestEntityTooLarge)
	// 画布导出：导出的文件超出导入上限时拒绝导出（导出了也导不回来），具体原因用 WithMsg 给出
	ErrCanvasExportTooLarge = def(30008, "画布太大，超过导入上限，无法导出", http.StatusRequestEntityTooLarge)
	// 分镜表「从剧本拆分镜」：积分不足复用 40001
	ErrStoryboardScriptEmpty   = def(30011, "剧本节点还没有内容", http.StatusBadRequest)
	ErrStoryboardScriptTooLong = def(30012, "剧本超过 2 万字，请分场拆分镜", http.StatusBadRequest)
	ErrStoryboardNoModel       = def(30013, "没有可用的 Agent 模型", http.StatusBadRequest)
	ErrStoryboardSplitBusy     = def(30014, "这张分镜表正在拆分镜", http.StatusConflict)
	ErrStoryboardSplitFailed   = def(30015, "拆分镜失败：模型两次输出都不合格，请重试", http.StatusBadGateway)
	ErrStoryboardModelCall     = def(30016, "文本模型调用失败，请稍后重试", http.StatusBadGateway) // Msg 换成上游返回的错误原文
	ErrStoryboardJobNotFound   = def(30017, "拆分镜任务不存在", http.StatusNotFound)
)

// 生成任务 / 积分 / 素材 / AI 配置模块 4xxxx
var (
	ErrInsufficientCredits = def(40001, "积分不足", http.StatusPaymentRequired)
	ErrTooManyTasks        = def(40002, "排队中的任务已达上限，请等前面的任务完成后再试", http.StatusTooManyRequests)
	ErrModelUnavailable    = def(40003, "模型不可用或已下线", http.StatusBadRequest)
	ErrTaskNotFound        = def(40004, "任务不存在", http.StatusNotFound)
	ErrTaskNotCancelable   = def(40005, "任务已结束，无法取消", http.StatusConflict)
	ErrTaskInput           = def(40006, "生成参数不合法", http.StatusBadRequest) // 字段级错误写进 Msg
	ErrAssetNotFound       = def(40007, "素材不存在", http.StatusNotFound)
	ErrAssetInvalid        = def(40008, "素材不合法", http.StatusBadRequest)
	ErrAssetTooLarge       = def(40009, "素材超过大小限制", http.StatusRequestEntityTooLarge)
	ErrConfigInvalid       = def(40010, "配置校验未通过", http.StatusBadRequest) // 错误列表写进 Msg
	ErrConfigNotFound      = def(40011, "配置不存在", http.StatusNotFound)
	ErrSecretNotSet        = def(40013, "凭证尚未设置", http.StatusConflict)
	ErrWSTicketInvalid     = def(40014, "连接凭证无效或已过期", http.StatusUnauthorized)
	ErrGenerationBudget    = def(40015, "生成报价超过本次积分上限", http.StatusPaymentRequired)
	ErrAssetDeleteConflict = def(40016, "素材仍被画布引用，请确认后重试", http.StatusConflict)
	ErrAssetDeleteFailed   = def(40017, "素材删除失败，请稍后重试", http.StatusBadGateway)
)

// 协议插件 / 渠道 / 模型删除 5xxxx
var (
	ErrPluginNotFound     = def(50001, "插件不存在", http.StatusNotFound)
	ErrPluginPrecheck     = def(50002, "插件预检未通过", http.StatusBadRequest) // 问题列表写进上传响应的 issues
	ErrPluginVersionDup   = def(50003, "该插件版本号已存在，请修改 meta.version", http.StatusConflict)
	ErrPluginDisabled     = def(50004, "插件已停用", http.StatusConflict)
	ErrPluginInUse        = def(50005, "插件版本仍被模型或进行中的任务使用，无法删除", http.StatusConflict)
	ErrPluginBuiltin      = def(50006, "内置插件不能被删除或覆盖", http.StatusConflict)
	ErrPluginTooLarge     = def(50007, "插件文件超过大小限制", http.StatusRequestEntityTooLarge)
	ErrPluginBuiltinDel   = def(50008, "内置插件不能删除，只能停用", http.StatusConflict)
	ErrChannelNotFound    = def(50011, "渠道不存在", http.StatusNotFound)
	ErrChannelExists      = def(50012, "渠道 key 已存在", http.StatusConflict)
	ErrChannelInvalid     = def(50013, "渠道配置不合法", http.StatusBadRequest) // 具体原因写进 Msg
	ErrChannelDisabled    = def(50014, "渠道已停用", http.StatusConflict)
	ErrChannelSecretUnset = def(50015, "渠道 Key 尚未设置", http.StatusConflict)
	ErrChannelInUse       = def(50016, "渠道仍被模型或进行中的任务使用，无法删除", http.StatusConflict) // 带数量的原因写进 Msg
	ErrRunnerUnavailable  = def(50021, "插件运行时暂不可用，请稍后重试", http.StatusServiceUnavailable)
	ErrPluginOpFailed     = def(50022, "插件调用失败", http.StatusBadGateway)   // 历史：连通性检查 / 导入失败，原因写进 Msg（已脱敏）
	ErrChannelPullFailed  = def(50023, "拉取上游模型失败", http.StatusBadGateway) // 上游不通 / 401 / 返回格式不符 / 超时，原因写进 Msg（已脱敏）
	ErrModelEnabled       = def(50031, "模型还在上线，先下线再删除", http.StatusConflict)
)

// 存储配置 / 浏览器直传 51xxx
var (
	ErrStorageNotFound        = def(51001, "存储不存在", http.StatusNotFound)
	ErrStorageNameDup         = def(51002, "存储名称已存在", http.StatusConflict)
	ErrStorageInvalid         = def(51003, "存储配置不合法", http.StatusBadRequest) // 具体原因写进 Msg
	ErrStorageInUse           = def(51004, "存储仍被素材或进行中的上传使用，无法删除", http.StatusConflict)
	ErrStorageFieldLocked     = def(51005, "该存储已有素材引用，定位字段不能修改", http.StatusConflict) // 被锁字段写进 Msg
	ErrStorageBuiltin         = def(51006, "内置存储不能修改或删除", http.StatusConflict)
	ErrStorageCheckFailed     = def(51007, "存储连接测试未通过", http.StatusBadRequest) // 失败步骤与原因写进 Msg
	ErrStorageUnavailable     = def(51008, "存储暂不可用，请稍后重试", http.StatusBadGateway)
	ErrStorageVersionConflict = def(51009, "存储配置已被其他人修改，请刷新后重试", http.StatusConflict)
	ErrStorageNotChecked      = def(51010, "最近一次连接测试未通过，不能设为默认存储", http.StatusConflict)
	ErrStorageIsDefault       = def(51011, "默认存储不能删除，请先把其他存储设为默认", http.StatusConflict)
	ErrStorageSecretUnset     = def(51012, "存储密钥尚未设置", http.StatusConflict)
	ErrUploadIntentNotFound   = def(51021, "上传申请不存在或已过期", http.StatusNotFound)
	ErrUploadSizeMismatch     = def(51022, "上传的文件大小与申请不一致", http.StatusBadRequest)
	ErrUploadDirectDisabled   = def(51023, "当前存储未开启浏览器直传", http.StatusConflict)
)

// 图片处理服务 52xxx
var (
	ErrProcessorNotFound        = def(52001, "图片处理服务不存在", http.StatusNotFound)
	ErrProcessorNameDup         = def(52002, "图片处理服务名称已存在", http.StatusConflict)
	ErrProcessorInvalid         = def(52003, "图片处理服务配置不合法", http.StatusBadRequest) // 具体原因写进 Msg
	ErrProcessorVersionConflict = def(52004, "图片处理服务已被其他人修改，请刷新后重试", http.StatusConflict)
	ErrProcessorStorageMismatch = def(52005, "处理服务厂商与存储不匹配", http.StatusBadRequest) // 具体原因写进 Msg
	ErrProcessorStorageBound    = def(52006, "该存储已被另一个已发布的图片处理服务绑定", http.StatusConflict)
	ErrProcessorNotChecked      = def(52007, "当前草稿还没有通过校验与试跑，不能发布", http.StatusConflict)
	ErrProcessorPublished       = def(52008, "已发布的图片处理服务不能删除，请先停用", http.StatusConflict)
	ErrProcessorNoPrevious      = def(52009, "没有可回滚的版本", http.StatusConflict)
	ErrProcessorNotPublished    = def(52010, "图片处理服务不是已发布状态", http.StatusConflict)
)

// 用户管理与注册 53xxx
var (
	ErrRegisterClosed      = def(53001, "暂未开放注册", http.StatusForbidden)
	ErrEmailExists         = def(53002, "该邮箱已注册", http.StatusConflict)
	ErrCodeInvalid         = def(53003, "验证码错误或已过期", http.StatusBadRequest)
	ErrAccountDisabled     = def(53004, "账号已被停用，请联系管理员", http.StatusForbidden)
	ErrCreditAdjustInvalid = def(53005, "积分调整不合法", http.StatusBadRequest)   // 原因写进 Msg
	ErrSMTPInvalid         = def(53006, "邮件服务配置不合法", http.StatusBadRequest) // 原因写进 Msg
	ErrSMTPSendFailed      = def(53007, "邮件发送失败", http.StatusBadGateway)    // 原因写进 Msg（已脱敏）
	ErrSMTPNotConfigured   = def(53008, "邮件服务未配置", http.StatusConflict)
)

// 登录页展示 54xxx
var (
	ErrShowcaseNotFound      = def(54001, "登录页展示条目不存在", http.StatusNotFound)
	ErrShowcaseInvalid       = def(54002, "登录页展示参数不合法", http.StatusBadRequest)          // 具体原因写进 Msg
	ErrShowcaseOrderMismatch = def(54003, "排序列表与现有条目不一致，请刷新后重试", http.StatusBadRequest) // 多了、少了或重复了条目
)

// 首页公告 56xxx
var (
	ErrAnnouncementNotFound      = def(56001, "公告不存在或已删除", http.StatusNotFound)
	ErrAnnouncementInvalid       = def(56002, "公告内容不合法", http.StatusBadRequest)        // 具体原因写进 Msg
	ErrAnnouncementOrderMismatch = def(56003, "公告列表已变化，请刷新后重试", http.StatusBadRequest) // 排序列表多了、少了或重复了公告
)

// 个人中心 55xxx
var (
	ErrOldPasswordWrong    = def(55001, "当前密码错误", http.StatusBadRequest) // 剩余尝试次数写进 Msg
	ErrPasswordSame        = def(55002, "新密码不能与当前密码相同", http.StatusBadRequest)
	ErrPasswordWeak        = def(55003, "密码过于常见，请换一个", http.StatusBadRequest) // 等于用户名也归入此码，Msg 为“密码不能与用户名相同”
	ErrPasswordTooFrequent = def(55004, "尝试过于频繁，请稍后再试", http.StatusTooManyRequests)
	ErrAvatarFormat        = def(55005, "头像格式不支持，请上传 PNG / JPEG / WebP / GIF", http.StatusBadRequest)
	ErrAvatarTooLarge      = def(55006, "头像文件过大", http.StatusBadRequest) // 文件超过 2MB 或尺寸超过 2048×2048，原因写进 Msg
)

// 画布 Agent 模块 6xxxx
var (
	ErrAgentRunActive      = def(60001, "这个画布上已有运行中的 Agent", http.StatusConflict)
	ErrAgentModelNA        = def(60002, "Agent 模型不可用", http.StatusBadRequest)
	ErrAgentState          = def(60003, "当前状态不允许这个操作", http.StatusConflict)
	ErrAgentApprovalGone   = def(60004, "审批已处理或已过期", http.StatusConflict)
	ErrAgentUnavailable    = def(60005, "Agent 暂不可用，请稍后重试", http.StatusServiceUnavailable)
	ErrAgentWriteConflict  = def(60006, "画布写入冲突，重试仍未成功", http.StatusConflict)
	ErrAgentAlreadyUndone  = def(60007, "本轮已撤销", http.StatusConflict)
	ErrAgentOverBudget     = def(60008, "超出本轮积分预算", http.StatusPaymentRequired)
	ErrAgentSessionLimit   = def(60010, "这个画布的会话数量已达上限", http.StatusConflict)
	ErrAgentSessionMissing = def(60011, "会话不存在", http.StatusNotFound)
	ErrAgentRunMissing     = def(60012, "运行不存在", http.StatusNotFound)
	ErrAgentApprovalMiss   = def(60013, "审批不存在", http.StatusNotFound)
	ErrAgentRunNotEnded    = def(60014, "运行还没结束，结束后才能评价", http.StatusConflict)
	ErrAgentNodeUnread     = def(60015, "修改已有节点前必须先读取详情", http.StatusConflict)
)

// Agent 技能管理 61xxx
var (
	ErrSkillImportGone     = def(61001, "导入已过期或不存在，请重新上传", http.StatusNotFound)
	ErrSkillPrecheckFailed = def(61002, "预检未通过，不能导入", http.StatusConflict)
	ErrSkillBuiltinName    = def(61003, "与内置技能同名，不能导入", http.StatusConflict)
	ErrSkillNotFound       = def(61004, "技能不存在", http.StatusNotFound)
	ErrSkillVersionMissing = def(61005, "技能版本不存在", http.StatusNotFound)
	ErrSkillSameContent    = def(61006, "内容与已有版本相同", http.StatusConflict)
	ErrSkillBuiltin        = def(61007, "内置技能不可修改", http.StatusConflict)
	ErrSkillActiveVersion  = def(61008, "生效版本不能删除", http.StatusConflict)
	ErrSkillCannotEnable   = def(61009, "无法启用", http.StatusConflict) // 原因写进 Msg
	ErrSkillNeedDisable    = def(61010, "请先关闭所有使用场景再删除", http.StatusConflict)
	ErrSkillTooLarge       = def(61011, "技能包超过大小限制", http.StatusRequestEntityTooLarge)
)

// 首页对话 62xxx（62003 原「默认创作不能删除」已随默认创作取消而废弃，62004 留给「发到画布」）
var (
	ErrConversationNotFound = def(62001, "对话不存在", http.StatusNotFound)
	ErrConversationLimit    = def(62002, "对话数量已达上限，请先删除不用的对话", http.StatusConflict)
	ErrRecordNotFound       = def(62005, "记录不存在", http.StatusNotFound)
)

// 系统升级 63xxx
var (
	ErrUpdaterUnavailable = def(63001, "一键升级未启用或无法连接", http.StatusConflict) // 原因写进 Msg
	ErrUpgradeRunning     = def(63002, "已有升级在进行中", http.StatusConflict)
	ErrUpgradeTarget      = def(63003, "不能升级或回退到这个版本", http.StatusBadRequest) // 原因写进 Msg
	ErrUpgradeLatestTag   = def(63004, "部署使用 latest 镜像，不能一键升级", http.StatusConflict)
)

// 资产库 64xxx
var (
	ErrAssetFolderInvalid  = def(64001, "文件夹名称不合法", http.StatusBadRequest) // 具体原因写进 Msg
	ErrAssetFolderDup      = def(64002, "已有同名文件夹", http.StatusConflict)
	ErrAssetFolderLimit    = def(64003, "文件夹数量已达上限", http.StatusConflict)
	ErrAssetFolderNotFound = def(64004, "文件夹不存在", http.StatusNotFound)
	ErrLibraryItemNotFound = def(64005, "资产库条目不存在", http.StatusNotFound)
)

// 支付（积分充值）65xxx
var (
	ErrPaymentDisabled     = def(65001, "支付功能未开启", http.StatusForbidden)
	ErrPayMethodUnavail    = def(65002, "该支付方式暂不可用", http.StatusConflict) // 原因写进 Msg
	ErrProductUnavailable  = def(65003, "商品不存在或已下架", http.StatusNotFound)
	ErrTooManyPendingOrder = def(65004, "未完成的订单过多，请先完成或取消", http.StatusTooManyRequests)
	ErrPayCreateFailed     = def(65005, "渠道下单失败，请稍后重试或换一种支付方式", http.StatusBadGateway)
	ErrPayOrderNotFound    = def(65006, "订单不存在", http.StatusNotFound)
	ErrPayOrderState       = def(65007, "订单当前状态不允许该操作", http.StatusConflict)
	ErrPayQueryUnsupported = def(65008, "该渠道不支持查单", http.StatusConflict)
	ErrPayChannelConfig    = def(65009, "渠道配置校验失败", http.StatusBadRequest) // 具体原因写进 Msg（已脱敏）
	ErrPayChannelLocked    = def(65010, "渠道有未完成订单，暂不能修改商户身份或密钥", http.StatusConflict)
	ErrPayVersionConflict  = def(65011, "配置已被他人修改，请刷新后重试", http.StatusConflict)
	ErrProductHasOrders    = def(65012, "商品已有订单，只能下架不能删除", http.StatusConflict)
	ErrPayBaseURLMissing   = def(65013, "请先配置站点公网地址", http.StatusBadRequest)
	ErrPayTooFrequent      = def(65014, "操作过于频繁，请稍后再试", http.StatusTooManyRequests)
	ErrPayUpstream         = def(65015, "渠道请求失败，请稍后重试", http.StatusBadGateway)
)

// 短剧工作室 67xxx。
var (
	ErrDramaNotFound             = def(67001, "短剧不存在", http.StatusNotFound)
	ErrDramaSourceInvalid        = def(67002, "原文格式不支持或内容为空", http.StatusBadRequest)
	ErrDramaSourceTooLong        = def(67003, "原文超过 500 万字", http.StatusBadRequest)
	ErrDramaJobBusy              = def(67004, "已有进行中的任务，完成后再试", http.StatusConflict)
	ErrDramaEpisodeLocked        = def(67005, "这一集已拆解资产，剧本已锁定", http.StatusConflict)
	ErrDramaStepNotReady         = def(67006, "前置步骤未完成", http.StatusBadRequest)
	ErrDramaNoTextModel          = def(67007, "没有可用的 Agent 模型", http.StatusBadRequest)
	ErrDramaOutputInvalid        = def(67008, "模型输出无法解析", http.StatusBadGateway)
	ErrDramaSegmentNotFound      = def(67009, "片段不存在", http.StatusNotFound)
	ErrDramaNothingToCompose     = def(67010, "这一集还没有可合成的片段", http.StatusBadRequest)
	ErrDramaTakeInvalid          = def(67011, "只能采用本片段已成功的结果", http.StatusBadRequest)
	ErrDramaSegmentOrderInvalid  = def(67012, "排序必须包含该集全部片段", http.StatusBadRequest)
	ErrDramaStoryboardHasTakes   = def(67013, "这一集已有生成结果，重新生成分镜会清空片段", http.StatusConflict)
	ErrDramaSourceExpired        = def(67014, "文件已过期，请重新上传", http.StatusNotFound)
	ErrDramaCustomPrompt         = def(67015, "自定义提示词或技能导致输出不合格", http.StatusBadGateway)
	ErrDramaPromptNotFound       = def(67016, "我的提示词不存在", http.StatusNotFound)
	ErrDramaPromptInvalid        = def(67017, "提示词正文为空、超长或名称重复", http.StatusBadRequest)
	ErrDramaSkillUnavailable     = def(67018, "技能不可用", http.StatusBadRequest)
	ErrDramaPhase                = def(67019, "当前阶段不允许这个操作", http.StatusConflict)
	ErrDramaEpisodeSourceTooLong = def(67020, "单集对应原文过长", http.StatusBadRequest)
	ErrDramaReserved             = def(67021, "预留错误码", http.StatusBadRequest)
	ErrDramaContext              = def(67022, "模型上下文不足", http.StatusBadRequest)
	ErrDramaAdaptFormat          = def(67023, "不支持转写为这种格式", http.StatusBadRequest)
	ErrDramaAdaptEmpty           = def(67024, "原稿是空的", http.StatusBadRequest)
	ErrDramaAdaptBusy            = def(67025, "这个片段正在转写", http.StatusConflict)
	ErrDramaAdaptFailed          = def(67026, "转写结果不合格，请重试", http.StatusBadGateway)
	ErrDramaAdaptMissing         = def(67027, "还没有这个格式的转写稿", http.StatusBadRequest)
	ErrDramaModelCall            = def(67028, "文本模型调用失败", http.StatusBadGateway)     // Msg 换成上游返回的错误原文
	ErrDramaContentFiltered      = def(67029, "内容触发了模型的安全过滤", http.StatusBadGateway) // 上游按安全策略截断输出；Msg 可点名被过滤的资产
	ErrDramaScriptInvalid        = def(67043, "剧本结构不合法", http.StatusBadRequest)      // Msg 写明第几场第几行和原因
	ErrDramaScriptRefs           = def(67044, "人物或地点仍被剧本引用", http.StatusConflict)    // Msg 写明引用它的集号
	ErrDramaScriptNameTaken      = def(67045, "名字已存在", http.StatusConflict)          // 同一短剧内人物或地点重名（含别名）
	ErrDramaOutputTruncated      = def(67030, "模型单次输出超过最大输出被截断，请在后台调大该模型的最大输出，或换用输出更长的模型", http.StatusBadGateway)
	ErrDramaPresetChanged        = def(67031, "提示词已移除或更新，请刷新后重新选择", http.StatusConflict)
	ErrDramaPresetDefault        = def(67032, "请先把另一条已启用的提示词设为默认", http.StatusConflict)
	ErrDramaPromptPresetNotFound = def(67033, "内置提示词不存在", http.StatusNotFound)
	ErrDramaPresetInactive       = def(67034, "仅已启用的提示词可以设为默认，已归档的提示词不可修改", http.StatusConflict)

	// 开拍预设（后台维护的题材 / 画风目录）
	ErrDramaPresetNotFound   = def(67037, "预设不存在", http.StatusNotFound)
	ErrDramaPresetInvalid    = def(67038, "预设参数不合法", http.StatusBadRequest)             // 具体原因写进 Msg
	ErrDramaPresetInUse      = def(67039, "预设仍被短剧使用，只能停用", http.StatusConflict)         // 具体条数写进 Msg
	ErrDramaPresetOrderBad   = def(67040, "排序列表与现有预设不一致，请刷新后重试", http.StatusBadRequest) // 多了、少了或重复了条目
	ErrDramaPresetFileFormat = def(67041, "预览图仅支持 WebP / PNG / JPEG", http.StatusBadRequest)
	ErrDramaPresetFileLarge  = def(67042, "预览图不能超过 2MB", http.StatusRequestEntityTooLarge)

	// 成片粗剪时间线
	ErrDramaTimelineConflict = def(67046, "时间线在别处被修改，已载入最新版本", http.StatusConflict)
	ErrDramaTimelineInvalid  = def(67047, "时间线不合法", http.StatusBadRequest)             // Msg 写明第几段和原因
	ErrDramaTimelineBroken   = def(67048, "时间线里有素材已失效，请换版本或删掉", http.StatusBadRequest) // Msg 写明第几段

	// 正文停滞：上游一直发思考增量、正文不增长、流也不结束（见 llmgateway.ErrContentStall）
	ErrDramaOutputStalled = def(67049, "模型长时间没有产出正文，上游连接可能已断，请重试", http.StatusBadGateway)
	ErrDramaImportChanged = def(67050, "短剧内容、素材或缺口确认已变化，请重新预览", http.StatusConflict)
	ErrDramaImportScope   = def(67051, "导入范围无效或没有可导入内容", http.StatusBadRequest)
	ErrDramaImportLimit   = def(67052, "本次导入超过画布容量，请缩小范围", http.StatusRequestEntityTooLarge)
	ErrDramaImportKey     = def(67053, "创建请求与已受理请求冲突", http.StatusConflict)
	ErrDramaImportFailed  = def(67054, "创建画布失败，请重新预览并创建", http.StatusInternalServerError)
)

// 环节协议层（stepkit）与营销工作室 68xxx。68001–68011、68015、68016、68018 由营销业务使用（见 docs/design/营销工作室/接口契约.md §6），
// 这里先落地环节协议层用到的四个，营销业务的在下面，积分不足复用 40001。
var (
	ErrStepNotFound     = def(68012, "环节不存在", http.StatusNotFound)
	ErrStepTrialNeeded  = def(68013, "生效前需要该候选试跑通过", http.StatusConflict)
	ErrStepSkillUnavail = def(68014, "技能或版本不可用", http.StatusBadRequest)
	ErrStepTrialBusy    = def(68017, "该环节已有试跑在进行", http.StatusConflict)
)

// 营销工作室 68xxx（业务部分；68012–68014、68017 在上面，属环节协议层）。积分不足复用 40001。
var (
	ErrMarketingNotFound     = def(68001, "营销项目不存在", http.StatusNotFound)
	ErrMarketingAssets       = def(68002, "商品图数量不对或素材无效", http.StatusBadRequest)
	ErrMarketingNoTextModel  = def(68003, "没有可用的看图文本模型", http.StatusServiceUnavailable)
	ErrMarketingVideoModel   = def(68004, "视频模型不可用或不支持所需参考", http.StatusBadRequest)
	ErrMarketingRefTooLong   = def(68005, "参考视频超出模型限制", http.StatusBadRequest)
	ErrMarketingScriptBusy   = def(68006, "脚本正在出片或重写，不能修改", http.StatusConflict)
	ErrMarketingRoundBusy    = def(68007, "这个项目正在写脚本", http.StatusConflict)
	ErrMarketingPromptLong   = def(68008, "提示词超出模型上限", http.StatusBadRequest)
	ErrMarketingConflict     = def(68009, "内容已在别处修改，请刷新后重试", http.StatusConflict)
	ErrMarketingBusyDelete   = def(68010, "有进行中的任务，不能删除", http.StatusConflict)
	ErrMarketingCanvasFailed = def(68011, "发到画布失败", http.StatusInternalServerError)
	ErrMarketingReverseBad   = def(68015, "拆解内容不合法", http.StatusBadRequest)
	ErrMarketingNoReverse    = def(68016, "没有可用的拆解，不能重写跟拍", http.StatusConflict)
	ErrMarketingAdaptFailed  = def(68018, "转写提示词失败：两次输出都不合格，请稍后重试", http.StatusBadGateway)
)

// 真人库（方舟虚拟人像库备案）69xxx。66xxx 曾被旧版角色卡使用，已发布的号段不复用。
var (
	ErrVirtualHumanNotFound       = def(69001, "真人不存在", http.StatusNotFound)
	ErrVirtualHumanImageNotFound  = def(69002, "图片不存在", http.StatusNotFound)
	ErrVirtualHumanInvalid        = def(69003, "参数不合法", http.StatusBadRequest) // 具体原因写进 Msg
	ErrVirtualHumanImageDup       = def(69004, "这张图片已在真人库里", http.StatusConflict)
	ErrVirtualHumanImageLimit     = def(69005, "每个真人最多 5 张图片", http.StatusConflict)
	ErrVirtualHumanInUse          = def(69006, "图片正被角色卡使用，先在角色卡里换掉或删掉", http.StatusConflict)
	ErrFilingNotConfigured        = def(69007, "管理员尚未配置虚拟人像库，暂时不能加入真人库", http.StatusConflict)
	ErrFilingUpstream             = def(69008, "方舟接口调用失败，请稍后重试", http.StatusBadGateway)
	ErrVirtualHumanLastImage      = def(69009, "这是唯一的图片，请改用移除真人", http.StatusConflict)
	ErrVirtualHumanImageNotPublic = def(69010, "素材地址不是公网地址，方舟拉取不到，请联系管理员配置对象存储或本地存储的公网地址", http.StatusConflict)
	ErrVirtualHumanRetryInvalid   = def(69011, "只有备案失败的图片可以重新提交", http.StatusConflict)
	ErrVirtualHumanLimit          = def(69012, "真人数量已达上限", http.StatusConflict)
	ErrFilingBatchNotFound        = def(69013, "备案批次不存在", http.StatusNotFound)
	ErrFilingBatchRequestConflict = def(69014, "本次请求已提交过不同内容，请重新确认", http.StatusConflict)
	ErrGenerationFilingRequired   = def(69015, "参考图尚无法在当前模型渠道使用备案引用", http.StatusConflict)
)

// 命令行设备授权（RFC 8628 简化版）20xxx：拿到令牌之前的申请、确认与轮询。
// 与网页登录的 401 / 403 分开报，CLI 才能据此判断「重登」还是「等一会儿再轮询」。
var (
	ErrCLIDeviceInvalid  = def(20010, "设备码无效或已过期，请重新执行登录", http.StatusBadRequest)
	ErrCLIDeviceState    = def(20011, "设备码当前状态不允许这个操作", http.StatusConflict)
	ErrCLIDeviceSlowDown = def(20012, "轮询太快，请按返回的 interval 间隔重试", http.StatusTooManyRequests)
	ErrCLIDeviceUserCode = def(20013, "用户码不对或已过期", http.StatusBadRequest)
	ErrCLIDeviceDisabled = def(20014, "账号已停用，不能授权命令行登录", http.StatusForbidden)
)
