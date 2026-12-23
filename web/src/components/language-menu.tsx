import { Globe, Languages } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALES, toLocale } from "@/i18n/locale";
import { LOCALE_NAMES, useLocale } from "@/i18n/use-locale";

/** 两种语言的单选项，菜单和子菜单共用 */
function LocaleOptions() {
  const { locale, setLocale } = useLocale();
  return (
    <DropdownMenuRadioGroup
      value={locale}
      onValueChange={(value) => {
        const next = toLocale(value);
        if (next) setLocale(next);
      }}
    >
      {LOCALES.map((item) => (
        <DropdownMenuRadioItem key={item} value={item} lang={item}>
          {LOCALE_NAMES[item]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/**
 * 画布右上角账号菜单里的「语言」子菜单。
 * 必须放在 DropdownMenuContent 里面。
 */
export function LanguageSubmenu() {
  const { t } = useTranslation();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Languages />
        {t("language.label")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <LocaleOptions />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * 独立的语言切换按钮（首页、后台和登录页右上角）：地球图标 + 当前语言名，点开选语言。
 * 没登录的英文用户也能切换。
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className={className}
            aria-label={t("language.label")}
          />
        }
      >
        <Globe />
        <span lang={locale}>{LOCALE_NAMES[locale]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="min-w-36">
        <LocaleOptions />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
