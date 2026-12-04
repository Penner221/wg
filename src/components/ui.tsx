import type { ReactNode } from "react";

export function Card({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Button({
  children,
  variant = "primary",
  disabled,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}) {
  const styles =
    variant === "primary"
      ? "bg-teal-700 text-white hover:bg-teal-800"
      : "bg-stone-200 text-stone-800 hover:bg-stone-300";
  return (
    <button
      type="submit"
      disabled={disabled}
      className={`rounded-xl px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${styles}`}
    >
      {children}
    </button>
  );
}

export function NotLoggedIn() {
  return (
    <Card title="Nicht eingeloggt">
      <p className="text-stone-600">
        Öffne deinen persönlichen Link, den du vom Admin bekommen hast. Danach bleibst du auf diesem
        Gerät eingeloggt.
      </p>
    </Card>
  );
}
