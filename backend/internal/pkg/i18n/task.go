package i18n

// TaskFailure translates the host's fixed messages, including historical rows.
// The source message also identifies variants of a code and protects provider text.
func TaskFailure(locale, code, message string) string {
	if locale == ZhCN || message == "" {
		return message
	}
	switch {
	case code == "timeout" && message == "生成超时，积分已退回":
		return T(locale, "errors.task.timeout", message, nil)
	case code == "timeout" && message == "排队超时，积分已退回":
		return T(locale, "errors.task.queue_timeout", message, nil)
	case code == "canceled" && message == "已取消，积分已退回":
		return T(locale, "errors.task.canceled", message, nil)
	case code == "canceled" && message == "已取消，已进入生成的积分不退回":
		return T(locale, "errors.task.canceled_charged", message, nil)
	case code == "submit_unknown" && message == "提交结果未知，积分已退回":
		return T(locale, "errors.task.submit_unknown", message, nil)
	case code == "transfer_failed" && message == "生成结果保存失败，积分已退回":
		return T(locale, "errors.task.transfer_failed", message, nil)
	case code == "provider_error" && message == "平台繁忙，请稍后重试":
		return T(locale, "errors.task.provider_error", message, nil)
	case code == "provider_balance" && message == "服务繁忙，请稍后再试":
		return T(locale, "errors.task.provider_balance", message, nil)
	case code == "moderation" && message == "内容未通过审核":
		return T(locale, "errors.task.moderation", message, nil)
	case code == "portrait_input_restricted" && message == "渠道限制使用这张人像参考图，请检查本镜头的参考图":
		return T(locale, "errors.task.portrait_input_restricted", message, nil)
	case code == "filed_image_unavailable" && message == "参考图的备案引用不可用，请检查本镜头的参考图":
		return T(locale, "errors.task.filed_image_unavailable", message, nil)
	case code == "invalid_param" && message == "参数不合法，请调整后重试":
		return T(locale, "errors.task.invalid_param", message, nil)
	default:
		return message
	}
}
