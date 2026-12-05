import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Baby,
  Bike,
  BookOpen,
  Briefcase,
  Car,
  Circle,
  CircleEllipsis,
  CircleHelp,
  Clapperboard,
  Coffee,
  CreditCard,
  Dumbbell,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  Music,
  PawPrint,
  Percent,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Target,
  TrendingUp,
  Undo2,
  Users,
  Utensils,
  Wallet,
  Banknote,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money/format";
import { useMoney } from "@/lib/money/store";
import type { BarColor } from "@/lib/money/types";

const ICONS: Record<string, LucideIcon> = {
  "arrow-down-left": ArrowDownLeft,
  "arrow-up-right": ArrowUpRight,
  baby: Baby,
  bike: Bike,
  "book-open": BookOpen,
  briefcase: Briefcase,
  banknote: Banknote,
  car: Car,
  "circle-ellipsis": CircleEllipsis,
  "circle-help": CircleHelp,
  clapperboard: Clapperboard,
  coffee: Coffee,
  "credit-card": CreditCard,
  dumbbell: Dumbbell,
  gift: Gift,
  "graduation-cap": GraduationCap,
  "hand-coins": HandCoins,
  "heart-pulse": HeartPulse,
  house: House,
  landmark: Landmark,
  music: Music,
  "paw-print": PawPrint,
  percent: Percent,
  plane: Plane,
  receipt: Receipt,
  scissors: Scissors,
  shirt: Shirt,
  "shopping-bag": ShoppingBag,
  smartphone: Smartphone,
  sparkles: Sparkles,
  target: Target,
  "trending-up": TrendingUp,
  "undo-2": Undo2,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
};

export const CATEGORY_ICONS = [
  "utensils",
  "coffee",
  "car",
  "bike",
  "receipt",
  "smartphone",
  "shopping-bag",
  "clapperboard",
  "heart-pulse",
  "gift",
  "banknote",
  "briefcase",
  "sparkles",
  "trending-up",
  "graduation-cap",
  "users",
  "wallet",
  "house",
  "plane",
  "shirt",
  "paw-print",
  "dumbbell",
  "baby",
  "book-open",
  "music",
  "scissors",
  "circle-ellipsis",
] as const;

export function IconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {CATEGORY_ICONS.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={item}
          className={`flex size-11 items-center justify-center rounded-2xl ${value === item ? "bg-accent text-accent-fg" : "bg-soft"}`}
          onClick={() => onChange(item)}
        >
          <Glyph name={item} className="size-4" />
        </button>
      ))}
    </div>
  );
}

export function Glyph({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}

export function useReady(): boolean {
  const hydrated = useMoney((state) => state.hydrated);
  useEffect(() => {
    void useMoney.persist.rehydrate();
  }, []);
  return hydrated;
}

export function useLang() {
  const locale = useMoney((state) => state.profile.locale);
  return (id: string, en: string) => (locale === "en" ? en : id);
}

export function useMoneyText() {
  const locale = useMoney((state) => state.profile.locale);
  const hide = useMoney((state) => state.profile.hideAmounts);
  return (amount: number) => formatMoney(amount, locale, hide);
}

export function Money({
  amount,
  tone = "ink",
  className,
}: {
  amount: number;
  tone?: "ink" | "expense" | "income" | "transfer" | "muted";
  className?: string;
}) {
  const text = useMoneyText();
  const color = {
    ink: "text-ink",
    expense: "text-expense",
    income: "text-income",
    transfer: "text-transfer",
    muted: "text-muted",
  }[tone];
  return <span className={cn("font-display tabular-nums tracking-tight", color, className)}>{text(amount)}</span>;
}

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "surface" }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition-[scale,background-color,color] duration-150 ease-out active:scale-[0.96] disabled:opacity-40",
        variant === "primary" && "bg-accent text-accent-fg",
        variant === "ghost" && "bg-transparent text-ink",
        variant === "danger" && "bg-bar-red text-surface",
        variant === "surface" && "bg-soft text-ink",
        className,
      )}
      {...props}
    />
  );
}

const BAR: Record<BarColor, string> = {
  gray: "bg-bar-gray",
  green: "bg-bar-green",
  orange: "bg-bar-orange",
  red: "bg-bar-red",
};

export function Meter({ value, color }: { value: number; color: BarColor }) {
  const width = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div className="h-2 overflow-hidden rounded-full bg-soft">
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out", BAR[color])} style={{ width: `${width}%` }} />
    </div>
  );
}

export function BootScreen() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 text-center text-ink">
      <p className="font-display text-4xl">Dompetku</p>
      <p className="mt-2 text-sm text-muted">Buku kas yang angkanya satu sumber.</p>
    </main>
  );
}

export function PageHead({
  title,
  action,
  back,
}: {
  title: string;
  action?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="flex items-center gap-2 pb-4">
      {back}
      <h1 className="flex-1 font-display text-2xl tracking-tight">{title}</h1>
      {action}
    </header>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-xs font-medium text-muted">{children}</span>;
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent",
        props.className,
      )}
    />
  );
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "min-h-12 w-full rounded-2xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent",
        props.className,
      )}
    />
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-3xl bg-surface px-4 py-4", className)}>{children}</section>;
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-line px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}
