import Link from "next/link";
import { ago, type Activity } from "@/lib/activity";
import { BellIcon, CartIcon, CheckIcon, FlagIcon, ScaleIcon } from "./icons";

const ICON = {
  done: { Icon: CheckIcon, className: "bg-brand-soft text-brand" },
  hint: { Icon: BellIcon, className: "bg-chip text-ink" },
  cart: { Icon: CartIcon, className: "bg-chip text-ink" },
  violation: { Icon: FlagIcon, className: "bg-warn-soft text-warn" },
  rule: { Icon: ScaleIcon, className: "bg-brand-soft text-brand" },
} as const;

/** Feed rows: icon, who did what, when; open things get a button. */
export function ActivityList({ items, now }: { items: Activity[]; now: Date }) {
  if (items.length === 0) {
    return <p className="px-1 text-[15px] text-muted">Noch nichts passiert. Sobald jemand etwas abhakt oder einträgt, steht es hier.</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => {
        const { Icon, className } = ICON[a.kind];
        return (
          <li key={a.id} className="flex items-center gap-3 py-3">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${className}`}>
              <Icon size={17} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] leading-snug">
                {a.actor && <strong className="font-semibold">{a.actor} </strong>}
                {a.text}
              </div>
              <div className="mt-0.5 text-[13px] text-muted">
                {ago(a.at, now)}
                {a.sub && ` · ${a.sub}`}
              </div>
            </div>
            {a.action && (
              <Link
                href={a.action.href}
                className="flex h-9 shrink-0 items-center rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink hover:bg-canvas"
              >
                {a.action.label}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
