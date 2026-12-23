import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { resetPasswordByEmail, sendForgotPasswordCode } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CODE_COOLDOWN_SECONDS,
  codeButtonState,
  mapAuthError,
  nextCountdown,
  validateConfirm,
  validateEmail,
} from "@/utils/auth/register-rules";
import { ApiError } from "@/utils/requests/request";

import { AUTH_ICON, AUTH_INPUT, AUTH_SUBMIT } from "./auth-panel";
import { PasswordField } from "./password-field";

/**
 * 找回密码：邮箱收验证码 → 设新密码（输两遍，须一致）。成功后回到登录页，不自动登录。
 * 邮箱是否存在不体现在响应里（后端做了防枚举）。
 * 邮箱和验证码都可以改：输错邮箱不必退出重填，冷却结束能直接重发。
 */
export function ForgotForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((value) => nextCountdown(value)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  /** 后端的具体原因优先（验证码错误、弱密码、限频各自不同），没有映射时才用兜底文案 */
  const applyError = (caught: unknown, fallback: string) => {
    if (!(caught instanceof ApiError)) {
      setError(fallback);
      return;
    }
    const hint = mapAuthError(caught.code, caught.message);
    setError(hint?.message || caught.message || fallback);
  };

  const sendCode = async () => {
    const bad = validateEmail(email);
    if (bad) {
      setError(bad);
      return;
    }
    setSending(true);
    setError("");
    try {
      await sendForgotPasswordCode({ email: email.trim() });
      setRemaining(CODE_COOLDOWN_SECONDS);
      toast.success(t("register.codeSent"));
    } catch (caught) {
      applyError(caught, t("forgot.sendFailed"));
    } finally {
      setSending(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    // 两次输入不一致时不发请求：手误输错的密码一旦通过规则就会真的成为新密码，而且验证码已被消耗
    const mismatch = validateConfirm(password, confirm);
    if (mismatch) {
      setError(mismatch);
      return;
    }
    setLoading(true);
    setError("");
    try {
      await resetPasswordByEmail({ email: email.trim(), code: code.trim(), password });
      toast.success(t("forgot.done"));
      onDone();
    } catch (caught) {
      applyError(caught, t("forgot.resetFailed"));
    } finally {
      setLoading(false);
    }
  };

  const codeButton = codeButtonState({
    remaining,
    sending,
    emailValid: validateEmail(email) === null,
  });

  return (
    <form className="mt-4 space-y-3" onSubmit={submit}>
      <div className="relative">
        <Label htmlFor="forgot-email" className="sr-only">
          {t("forgot.email")}
        </Label>
        <Mail className={AUTH_ICON} />
        <Input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={128}
          placeholder={t("forgot.emailPlaceholder")}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </div>

      <div className="relative">
        <Label htmlFor="forgot-code" className="sr-only">
          {t("forgot.code")}
        </Label>
        <ShieldCheck className={AUTH_ICON} />
        <Input
          id="forgot-code"
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          required
          minLength={6}
          maxLength={6}
          placeholder={t("forgot.codePlaceholder")}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          disabled={loading}
          className={AUTH_INPUT}
        />
        <button
          type="button"
          onClick={() => void sendCode()}
          disabled={codeButton.disabled || loading}
          className="text-on-stage-muted hover:text-on-stage absolute top-1/2 right-3 -translate-y-1/2 text-xs disabled:opacity-60"
        >
          {codeButton.label}
        </button>
      </div>

      <div className="relative">
        <Label htmlFor="forgot-password" className="sr-only">
          {t("forgot.newPassword")}
        </Label>
        <LockKeyhole className={AUTH_ICON} />
        <PasswordField
          id="forgot-password"
          name="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          placeholder={t("forgot.newPasswordPlaceholder")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </div>

      <div className="relative">
        <Label htmlFor="forgot-confirm" className="sr-only">
          {t("forgot.confirm")}
        </Label>
        <LockKeyhole className={AUTH_ICON} />
        {/* 不加 required：留空时用 validateConfirm 的文案提示，与不一致的提示同一处显示 */}
        <PasswordField
          id="forgot-confirm"
          name="confirm"
          autoComplete="new-password"
          maxLength={128}
          placeholder={t("forgot.confirmPlaceholder")}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          disabled={loading}
          className={AUTH_INPUT}
        />
      </div>

      {error && (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" disabled={loading} className={AUTH_SUBMIT}>
        {loading ? (
          <>
            <LoaderCircle className="size-4 animate-spin" /> {t("forgot.submitting")}
          </>
        ) : (
          <>
            {t("forgot.submit")} <ArrowRight className="size-4" />
          </>
        )}
      </Button>

      <button
        type="button"
        onClick={onDone}
        className="text-on-stage-muted hover:text-on-stage mx-auto flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-3.5" /> {t("forgot.back")}
      </button>
    </form>
  );
}
