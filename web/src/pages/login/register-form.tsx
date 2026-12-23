import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { register, sendRegisterCode } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/utils/requests/request";
import { setToken } from "@/utils/storage/token";
import {
  becameFirstAdmin,
  CODE_COOLDOWN_SECONDS,
  codeButtonState,
  hasRegisterErrors,
  mapAuthError,
  nextCountdown,
  validateEmail,
  validateRegisterForm,
  type RegisterErrors,
  type RegisterValues,
} from "@/utils/auth/register-rules";

import { AUTH_ICON, AUTH_INPUT, AUTH_SUBMIT } from "./auth-panel";
import { PasswordField } from "./password-field";

const EMPTY: RegisterValues = { username: "", email: "", code: "", password: "", confirm: "" };

/** 字段：左侧图标的胶囊输入框 + 就地错误；标签只给读屏 */
function Field({
  id,
  label,
  icon: Icon,
  error,
  children,
}: {
  id: string;
  label: string;
  icon: typeof UserRound;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <div className="relative">
        <Icon className={AUTH_ICON} />
        {children}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive pl-4 text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 注册表单：用户名、邮箱、验证码（可隐藏）、密码、确认密码。
 * 字段校验走 utils/auth/register-rules；请求失败的全局 toast 由拦截器弹，这里只做字段级就地提示。
 * @param needCode 是否需要邮箱验证码；false 为全新环境的首个账号
 * @param onSuccess 注册成功（token 已写入）后的回调，带回是否成为了首个超级管理员（以返回的角色为准）
 */
export function RegisterForm({
  needCode,
  onSuccess,
}: {
  needCode: boolean;
  onSuccess: (firstUser: boolean) => void;
}) {
  const { t } = useTranslation("auth");
  const [values, setValues] = useState<RegisterValues>(EMPTY);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((value) => nextCountdown(value)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  const set = (key: keyof RegisterValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    setFormError("");
  };

  const applyHint = (code: unknown, message?: string) => {
    const hint = mapAuthError(code, message);
    if (!hint) return;
    if (hint.field === "form") setFormError(hint.message);
    else setErrors((prev) => ({ ...prev, [hint.field]: hint.message }));
  };

  const sendCode = async () => {
    const emailError = validateEmail(values.email);
    if (emailError) {
      setErrors((prev) => ({ ...prev, email: emailError }));
      return;
    }
    setSending(true);
    try {
      await sendRegisterCode({ email: values.email.trim() });
      setRemaining(CODE_COOLDOWN_SECONDS);
      toast.success(t("register.codeSent"));
    } catch (error) {
      if (error instanceof ApiError) applyHint(error.code);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    const next = validateRegisterForm(values, needCode);
    setErrors(next);
    if (hasRegisterErrors(next)) return;
    setLoading(true);
    try {
      const result = await register({
        username: values.username.trim(),
        email: values.email.trim(),
        password: values.password,
        ...(needCode ? { code: values.code.trim() } : {}),
      });
      setToken(result.token, result.expire_at, result.role);
      onSuccess(becameFirstAdmin(result.role));
    } catch (error) {
      if (error instanceof ApiError) applyHint(error.code, error.message);
    } finally {
      setLoading(false);
    }
  };

  const codeButton = codeButtonState({
    remaining,
    sending,
    emailValid: validateEmail(values.email) === null,
  });

  return (
    <form className="space-y-3" onSubmit={handleSubmit} noValidate>
      <Field
        id="reg-username"
        label={t("register.username")}
        icon={UserRound}
        error={errors.username}
      >
        <Input
          id="reg-username"
          autoComplete="username"
          maxLength={64}
          placeholder={t("register.usernamePlaceholder")}
          value={values.username}
          onChange={(event) => set("username", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.username}
          className={AUTH_INPUT}
        />
      </Field>
      <Field id="reg-email" label={t("register.email")} icon={Mail} error={errors.email}>
        <Input
          id="reg-email"
          type="email"
          autoComplete="email"
          placeholder={t("register.email")}
          value={values.email}
          onChange={(event) => set("email", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.email}
          className={AUTH_INPUT}
        />
      </Field>
      {needCode && (
        <Field id="reg-code" label={t("register.code")} icon={ShieldCheck} error={errors.code}>
          <div className="flex gap-2">
            <Input
              id="reg-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder={t("register.codePlaceholder")}
              value={values.code}
              onChange={(event) => set("code", event.target.value.replace(/\D/g, ""))}
              disabled={loading}
              aria-invalid={!!errors.code}
              className={AUTH_INPUT}
            />
            <Button
              type="button"
              variant="outline"
              className="bg-chrome-hover ring-chrome-border h-11 w-32 shrink-0 rounded-full border-0 tabular-nums ring-1"
              disabled={codeButton.disabled || loading}
              onClick={() => void sendCode()}
            >
              {codeButton.label}
            </Button>
          </div>
        </Field>
      )}
      <Field
        id="reg-password"
        label={t("register.password")}
        icon={LockKeyhole}
        error={errors.password}
      >
        <PasswordField
          id="reg-password"
          autoComplete="new-password"
          maxLength={128}
          placeholder={t("register.passwordPlaceholder")}
          value={values.password}
          onChange={(event) => set("password", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.password}
          className={AUTH_INPUT}
        />
      </Field>
      <Field
        id="reg-confirm"
        label={t("register.confirm")}
        icon={LockKeyhole}
        error={errors.confirm}
      >
        <PasswordField
          id="reg-confirm"
          autoComplete="new-password"
          maxLength={128}
          placeholder={t("register.confirmPlaceholder")}
          value={values.confirm}
          onChange={(event) => set("confirm", event.target.value)}
          disabled={loading}
          aria-invalid={!!errors.confirm}
          className={AUTH_INPUT}
        />
      </Field>

      {formError && (
        <p role="alert" className="text-destructive text-center text-sm">
          {formError}
        </p>
      )}

      <Button type="submit" size="lg" disabled={loading} className={AUTH_SUBMIT}>
        {loading ? (
          <>
            <LoaderCircle className="size-4 animate-spin" /> {t("register.submitting")}
          </>
        ) : (
          <>
            {t("register.submit")} <ArrowRight className="size-4" />
          </>
        )}
      </Button>
    </form>
  );
}
