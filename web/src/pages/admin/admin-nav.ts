import {
  Activity,
  ArrowUpCircle,
  Clapperboard,
  Coins,
  Film,
  HardDrive,
  History,
  ImageDown,
  KeyRound,
  Lightbulb,
  Mail,
  LayoutDashboard,
  ListOrdered,
  Megaphone,
  Puzzle,
  RadioTower,
  ScrollText,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type AdminNavEntry = {
  /** 相对 /admin 的路径 */
  to: string;
  /** 侧栏条目右侧的小标，如新功能的「新」；不写则显示条目计数（有的话） */
  badge?: string;
  label: string;
  icon: LucideIcon;
};

export type AdminNavSection = { label: string; items: AdminNavEntry[] };

export const ADMIN_NAV: AdminNavSection[] = [
  {
    label: "ai",
    items: [
      { to: "ai/overview", label: "overview", icon: LayoutDashboard },
      { to: "ai/plugins", label: "plugins", icon: Puzzle },
      { to: "agent/skills", label: "skills", icon: Lightbulb },
      { to: "ai/queue", label: "queue", icon: ListOrdered },
      { to: "ai/channels", label: "channels", icon: RadioTower },
      { to: "agent/runs", label: "runs", icon: History },
      { to: "agent/tokens", label: "tokens", icon: KeyRound },
    ],
  },
  {
    label: "drama",
    items: [
      { to: "drama-presets", label: "dramaPresets", icon: Clapperboard },
      { to: "drama-prompt-presets", label: "dramaPrompts", icon: ScrollText },
    ],
  },
  {
    label: "users",
    items: [
      { to: "users", label: "userManagement", icon: Users },
      { to: "payment", label: "payment", icon: Wallet },
      { to: "usage", label: "usage", icon: Activity },
    ],
  },
  {
    label: "logs",
    items: [{ to: "logs/audits", label: "audits", icon: ScrollText }],
  },
  {
    label: "settings",
    items: [
      { to: "settings/storage", label: "storage", icon: HardDrive },
      { to: "settings/image-processor", label: "imageProcessor", icon: ImageDown },
      { to: "settings/register", label: "register", icon: UserPlus },
      { to: "settings/pricing", label: "pricing", icon: Coins },
      { to: "settings/email", label: "email", icon: Mail },
      { to: "settings/announcements", label: "announcements", icon: Megaphone },
      { to: "settings/showcase", label: "showcase", icon: Film },
      { to: "settings/version", label: "version", icon: ArrowUpCircle },
    ],
  },
];

/** 根据当前路径找出所属分组与条目，给面包屑用 */
export function findNav(pathname: string) {
  for (const group of ADMIN_NAV) {
    for (const item of group.items) {
      if (pathname.startsWith(`/admin/${item.to}`)) return { group, item };
    }
  }
  return null;
}
