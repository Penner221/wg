import type { ReactNode } from "react";

/** White rounded box; optional small heading above it, outside the box. */
export function Card({
  title,
  aside,
  children,
  className = "",
  padded = true,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section className={className}>
      {title && <SectionTitle aside={aside}>{title}</SectionTitle>}
      <div className={`rounded-2xl border border-line bg-white ${padded ? "px-4 py-3.5" : ""}`}>{children}</div>
    </section>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
      <h2 className="text-[13px] font-semibold text-muted">{children}</h2>
      {aside && <div className="text-[13px] text-muted">{aside}</div>}
    </div>
  );
}

/** Page heading with an optional line below and something on the right. */
export function PageHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 pt-2">
      <div className="min-w-0">
        <h1 className="text-[30px] leading-tight font-bold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

const BUTTON = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-line bg-white text-ink hover:bg-canvas",
  soft: "bg-brand-soft text-brand hover:bg-[#d6e8df]",
  quiet: "text-muted hover:text-ink underline-offset-2 hover:underline",
} as const;

export function Button({
  children,
  variant = "primary",
  disabled,
  name,
  value,
  full,
  size = "md",
}: {
  children: ReactNode;
  variant?: keyof typeof BUTTON;
  disabled?: boolean;
  name?: string;
  value?: string;
  full?: boolean;
  size?: "md" | "lg";
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        size === "lg" ? "h-13 px-5 text-base" : "h-11 px-4 text-[15px]"
      } ${full ? "w-full" : ""} ${BUTTON[variant]}`}
    >
      {children}
    </button>
  );
}

/** Round avatar with the first letter of a name; "me" is highlighted. */
export function Avatar({ name, me, size = 36 }: { name: string; me?: boolean; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${
        me ? "bg-brand text-white" : "bg-chip text-ink"
      }`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/**
 * Pill that works as a radio or checkbox without JavaScript: the input is visually hidden,
 * the pill shows its state through the `peer` classes.
 */
export function Chip({
  name,
  value,
  type = "radio",
  defaultChecked,
  disabled,
  required,
  children,
}: {
  name: string;
  value: string;
  type?: "radio" | "checkbox";
  defaultChecked?: boolean;
  disabled?: boolean;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="relative inline-flex">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        disabled={disabled}
        required={required}
        className="peer absolute inset-0 opacity-0"
      />
      <span className="inline-flex h-10 cursor-pointer items-center rounded-full border border-[#d4d2cd] bg-white px-3.5 text-[15px] font-medium text-ink peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-40">
        {children}
      </span>
    </label>
  );
}

/** Big selectable row for a sheet (radio), e.g. a situation or a rule. */
export function OptionRow({
  name,
  value,
  title,
  sub,
  right,
  icon,
  disabled,
  defaultChecked,
}: {
  name: string;
  value: string;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  defaultChecked?: boolean;
}) {
  return (
    <label className="relative block">
      <input
        type="radio"
        name={name}
        value={value}
        required
        disabled={disabled}
        defaultChecked={defaultChecked}
        className="peer absolute inset-0 opacity-0"
      />
      <span className="flex cursor-pointer items-center gap-3.5 rounded-2xl border border-line bg-white px-4 py-3.5 peer-checked:border-brand peer-checked:shadow-[inset_0_0_0_1px_var(--color-brand)] peer-focus-visible:outline-2 peer-focus-visible:outline-brand peer-disabled:cursor-not-allowed peer-disabled:opacity-45">
        {icon && (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f1f0ed]">{icon}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{title}</span>
          {sub && <span className="mt-0.5 block text-[13px] text-muted">{sub}</span>}
        </span>
        {right && <span className="shrink-0 text-[15px] font-semibold">{right}</span>}
      </span>
    </label>
  );
}

export const inputClass =
  "block h-12 w-full rounded-xl border border-[#d4d2cd] bg-white px-3.5 text-base text-ink placeholder:text-[#8a8a8f] focus:border-brand focus:outline-2 focus:outline-brand-soft";

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}

/** Small colored dot for status. */
export function Dot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${className}`} />;
}

export function NotLoggedIn() {
  return (
    <div className="pt-10">
      <h1 className="text-2xl font-bold tracking-tight">Nicht angemeldet</h1>
      <p className="mt-2 text-[15px] text-body">
        Öffne deinen persönlichen Link, den du vom Admin bekommen hast. Danach bleibst du auf diesem Gerät angemeldet.
      </p>
    </div>
  );
}
