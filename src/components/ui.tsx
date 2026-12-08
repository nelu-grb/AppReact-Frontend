import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

/* ------------------------------------------------------------------ */
/* Botón base                                                          */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'default' | 'secondary' | 'outline' | 'ghost';
type ButtonSize = 'default' | 'icon';

const buttonVariants: Record<ButtonVariant, string> = {
  default:
    'bg-primary text-primary-foreground shadow-hero hover:bg-primary/90 active:scale-[0.99]',
  secondary:
    'bg-secondary text-secondary-foreground hover:bg-secondary/70 active:scale-[0.99]',
  outline:
    'border border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent',
  ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
};

const buttonSizes: Record<ButtonSize, string> = {
  default: 'h-11 px-4 text-sm',
  icon: 'size-10',
};

export function buttonClass(
  variant: ButtonVariant = 'default',
  size: ButtonSize = 'default',
  className?: string,
) {
  return cn(
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50',
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

export function Button({
  variant = 'default',
  size = 'default',
  className,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

/* ------------------------------------------------------------------ */
/* Cabeceras y contenedores                                            */
/* ------------------------------------------------------------------ */

export function PageShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-8 sm:py-10', className)}>
      <div className="space-y-6">{children}</div>
    </div>
  );
}

export function PageHeader({
  eyebrow = 'Vista de demostración',
  title,
  subtitle,
  actions,
  live = true,
}: {
  eyebrow?: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  live?: boolean;
}) {
  return (
    <div className="animate-rise flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        <p className="eyebrow flex items-center gap-1.5 text-primary">
          {live && <span className="live-dot size-1.5 rounded-full bg-success" />}
          {eyebrow}
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold sm:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export interface HeroStat {
  label: string;
  value: ReactNode;
  hint: string;
}

export function HeroBanner({
  label,
  value,
  unit,
  progress,
  caption,
  stats,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  progress?: number;
  caption: string;
  stats: HeroStat[];
}) {
  return (
    <section className="animate-rise relative isolate overflow-hidden rounded-2xl bg-hero p-5 text-hero-foreground shadow-hero sm:p-8">
      <svg
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-10 h-full w-full text-hero-foreground"
      >
        <path
          d="M0 220V150l90-48 70 34 110-88 95 70 60-34 120 76 90-112 105 96 80-44 110 66 95-58 175 82v60Z"
          fill="currentColor"
          opacity="0.06"
        />
      </svg>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:items-center">
        <div className="min-w-0">
          <p className="eyebrow text-hero-muted">{label}</p>
          <p className="mt-3 break-words text-4xl font-semibold sm:text-5xl">
            {value}
            {unit && <span className="ml-1 text-2xl text-hero-muted">{unit}</span>}
          </p>
          {progress !== undefined && (
            <div
              role="progressbar"
              aria-label={label}
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-4 h-1.5 max-w-64 overflow-hidden rounded-full bg-hero-foreground/20"
            >
              <div
                className="h-full rounded-full bg-hero-foreground transition-all"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </div>
          )}
          <p className="mt-3 text-xs text-hero-muted">{caption}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0 border-l border-hero-foreground/25 pl-4">
              <dt className="eyebrow text-hero-muted">{s.label}</dt>
              <dd className="mt-2 whitespace-nowrap text-lg font-semibold">{s.value}</dd>
              <dd className="mt-1 text-xs text-hero-muted">{s.hint}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pills / filtros                                                     */
/* ------------------------------------------------------------------ */

export function Pills<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
    >
      {items.map((it) => {
        const active = it.id === value;
        return (
          <button
            type="button"
            aria-pressed={active}
            key={it.id}
            onClick={() => onChange(it.id)}
            className={cn(
              'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors',
              active
                ? 'border-transparent bg-primary text-primary-foreground shadow-hero'
                : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-accent',
            )}
          >
            {it.label}
            {it.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[0.65rem] font-semibold tabular-nums',
                  active ? 'bg-hero text-hero-foreground' : 'bg-muted text-muted-foreground',
                )}
              >
                {it.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Badges de estado                                                    */
/* ------------------------------------------------------------------ */

const tones = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  primary: 'bg-primary text-primary-foreground',
  danger: 'bg-destructive/10 text-destructive',
  muted: 'bg-muted text-muted-foreground',
} as const;

export type Tone = keyof typeof tones;

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.7rem] font-semibold',
        tones[tone],
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Paneles                                                             */
/* ------------------------------------------------------------------ */

export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'animate-rise overflow-hidden rounded-xl border border-border bg-card shadow-card',
        className,
      )}
    >
      <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export const inputCls =
  'min-h-11 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none transition-colors focus:border-primary';
