import type { ReactNode } from "react";

export function Card({ title, aside, children }: { title?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white">
      {title && (
        <div className="flex items-baseline justify-between border-b border-stone-100 px-4 py-2.5">
          <h2 className="text-xs font-semibold tracking-wide text-stone-500 uppercase">{title}</h2>
          {aside && <div className="text-xs text-stone-500">{aside}</div>}
        </div>
      )}
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

export function Button({
  children,
  variant = "primary",
  disabled,
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  const styles =
    variant === "primary"
      ? "bg-stone-900 text-white hover:bg-stone-700"
      : "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50";
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={disabled}
      className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${styles}`}
    >
      {children}
    </button>
  );
}

/** Small colored dot for status. */
export function Dot({ className }: { className: string }) {
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${className}`} />;
}

export function NotLoggedIn() {
  return (
    <Card title="Nicht angemeldet">
      <p className="text-sm text-stone-600">
        Öffne deinen persönlichen Link, den du vom Admin bekommen hast. Danach bleibst du auf diesem
        Gerät angemeldet.
      </p>
    </Card>
  );
}
