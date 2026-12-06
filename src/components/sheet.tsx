"use client";

import { useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { CloseIcon } from "./icons";

/**
 * A button that opens a bottom sheet (native <dialog>). Forms inside close the sheet when sent;
 * the server action then refreshes the page behind it.
 */
export function Sheet({
  title,
  sub,
  trigger,
  triggerClassName,
  triggerLabel,
  children,
}: {
  title: string;
  sub?: ReactNode;
  trigger: ReactNode;
  triggerClassName: string;
  triggerLabel?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label={triggerLabel} className={triggerClassName} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="sheet"
        aria-label={title}
        // Tapping the dimmed area closes the sheet
        onClick={(e) => e.target === ref.current && ref.current.close()}
        onSubmit={() => setTimeout(() => ref.current?.close(), 0)}
      >
        <div className="px-5 pt-2.5 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
          <div aria-hidden="true" className="mx-auto h-1.5 w-10 rounded-full bg-[#d4d2cd]" />
          <div className="mt-3.5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{title}</h2>
            <button
              type="button"
              aria-label="Schließen"
              onClick={() => ref.current?.close()}
              className="flex size-9 items-center justify-center rounded-full bg-[#f1f0ed] text-body"
            >
              <CloseIcon size={16} strokeWidth={2.2} />
            </button>
          </div>
          {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
          <div className="mt-4">{children}</div>
        </div>
      </dialog>
    </>
  );
}

/** Submit button that shows it is working while the server action runs. */
export function SubmitButton({
  children,
  variant = "primary",
  disabled,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className={`flex h-13 w-full items-center justify-center rounded-xl text-base font-semibold transition-colors disabled:opacity-50 ${
        variant === "primary" ? "bg-brand text-white hover:bg-brand-dark" : "border border-line bg-white text-ink"
      }`}
    >
      {pending ? "Wird gesendet …" : children}
    </button>
  );
}
