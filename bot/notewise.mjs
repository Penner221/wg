// Notewise bridge: the owner's private chat with the bot is their personal notes app.
// Everything the owner writes or speaks there goes to Notewise (a Supabase Edge Function in another project),
// and Notewise's morning overview and reminders are fetched from there and sent to the owner.
// Nobody else can reach it: only messages from NOTEWISE_OWNER_NUMBER are forwarded.
// Off unless NOTEWISE_URL, NOTEWISE_KEY and NOTEWISE_OWNER_NUMBER are all set.
const URL_ = process.env.NOTEWISE_URL;
const KEY = process.env.NOTEWISE_KEY;
const OWNER = (process.env.NOTEWISE_OWNER_NUMBER ?? "").replace(/\D/g, ""); // digits only, e.g. 4915112345678

export const notewiseEnabled = Boolean(URL_ && KEY && OWNER);
export const notewiseOwnerJid = `${OWNER}@s.whatsapp.net`;
export const NOTEWISE_POLL_EVERY = 60 * 1000;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

/** True when a phone-number JID (…@s.whatsapp.net) is the owner's. */
export function isNotewiseOwner(pnJid) {
  if (!notewiseEnabled || !pnJid?.endsWith("@s.whatsapp.net")) return false;
  return pnJid.split("@")[0].split(":")[0].replace(/\D/g, "") === OWNER;
}

async function call(body) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-notewise-key": KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90 * 1000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(`Notewise ${body.action}: ${res.status} ${data?.error ?? ""}`);
  return data;
}

/** Sends one message to Notewise; returns the reply text (or null when there is nothing to say). */
export async function notewiseMessage({ id, text, audio, mimeType }) {
  if (audio && audio.length > MAX_AUDIO_BYTES) return "Die Sprachnachricht ist zu lang (höchstens etwa 5 MB).";
  const data = await call({
    action: "message",
    id,
    ...(audio ? { audio: audio.toString("base64"), mimeType: mimeType ?? "audio/ogg" } : { text }),
  });
  return data.reply ?? null;
}

/** Messages Notewise wants to send now (morning overview, reminders): [{ id, text }]. */
export async function notewisePoll() {
  return (await call({ action: "poll" })).messages ?? [];
}

/** Marks messages as sent so they are not delivered twice. */
export async function notewiseAck(ids) {
  if (ids.length) await call({ action: "ack", ids });
}
