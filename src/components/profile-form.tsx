import { updateProfile } from "@/app/actions";
import type { Member } from "@/lib/db";
import { SubmitButton } from "./sheet";
import { Field, inputClass } from "./ui";

/** Name and WhatsApp number; used on first visit and in the account page. */
export function ProfileForm({ me, firstVisit }: { me: Member; firstVisit?: boolean }) {
  return (
    <form action={updateProfile} className="space-y-4">
      <Field label="Name">
        <input
          name="name"
          required
          minLength={2}
          maxLength={30}
          defaultValue={firstVisit ? "" : me.name}
          placeholder="Dein Vorname"
          className={inputClass}
        />
      </Field>
      <Field label="WhatsApp-Nummer (optional)">
        <input name="phone" type="tel" defaultValue={me.phone ? `+${me.phone}` : ""} placeholder="0151 …" className={inputClass} />
      </Field>
      <p className="text-[13px] text-muted">Mit Nummer erkennt dich der Bot, wenn du ihm in der Gruppe schreibst.</p>
      <SubmitButton>Speichern</SubmitButton>
    </form>
  );
}
