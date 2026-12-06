// WhatsApp bot for the WG cleaning plan: posts app events and reminders into the group.
// First start: scan the QR code shown in the web app (Verwaltung > WhatsApp), or set WA_PAIR_NUMBER for a pairing code.
import makeWASocket, {
  areJidsSameUser,
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  useMultiFileAuthState,
} from "baileys";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { outboxMessages, quietHours, reminderMessages } from "./jobs.mjs";
import { answer, markReplied, replyDelay } from "./replies.mjs";

const GROUP_NAME = process.env.WA_GROUP_NAME;
const PAIR_NUMBER = process.env.WA_PAIR_NUMBER; // digits only, e.g. 4915112345678
const DRY_RUN = process.env.DRY_RUN === "1"; // log messages instead of sending
const OUTBOX_EVERY = 30 * 1000;
const REMINDERS_EVERY = 15 * 60 * 1000;

let sock = null;
let groupJid = null;
let ready = false;
const AUTH_DIR = fileURLToPath(new URL("./auth", import.meta.url));
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

/** Shares the pairing QR code and connection state with the web app. */
async function setStatus(values) {
  const { error } = await db.from("bot_status").update({ ...values, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) console.error("Status update failed:", error.message);
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  sock = makeWASocket({
    auth: state,
    logger: pino({ level: "warn" }),
    browser: Browsers.ubuntu("Putzplan-Bot"),
    markOnlineOnConnect: false,
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return; // only new messages, not history
    for (const msg of messages) {
      try {
        await handleIncoming(msg);
      } catch (error) {
        console.error("Reply failed:", error);
      }
    }
  });

  let pairingRequested = false;
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (PAIR_NUMBER && !pairingRequested) {
        pairingRequested = true;
        const code = await sock.requestPairingCode(PAIR_NUMBER);
        console.log(`\nPairing code: ${code}\nWhatsApp Business > Verknüpfte Geräte > Mit Telefonnummer verknüpfen\n`);
      } else if (!PAIR_NUMBER) {
        qrcode.generate(qr, { small: true });
        await setStatus({ qr, connected: false });
      }
    }
    if (connection === "open") {
      console.log("WhatsApp connected");
      await setStatus({ qr: null, connected: true });
      await findGroup();
      ready = true;
    }
    if (connection === "close") {
      ready = false;
      await setStatus({ connected: false });
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        // Unlinked on the phone: forget the session so the next start shows a new QR code
        console.error("Logged out, removing session for re-pairing");
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        process.exit(1);
      }
      console.log(`Connection closed (${code}), reconnecting in 5 s`);
      setTimeout(connect, 5000);
    }
  });
}

async function findGroup() {
  const groups = Object.values(await sock.groupFetchAllParticipating());
  const match = groups.find((g) => g.subject.trim().toLowerCase() === GROUP_NAME?.trim().toLowerCase());
  if (match) {
    groupJid = match.id;
    console.log(`Posting into group "${match.subject}"`);
  } else {
    console.error(`Group "${GROUP_NAME}" not found. Groups this number is in:`);
    for (const g of groups) console.error(`  - ${g.subject}`);
  }
}

/** True when a JID belongs to the bot's own account (phone number or WhatsApp's hidden LID). */
function isMe(jid) {
  return !!jid && (areJidsSameUser(jid, sock.user?.id) || areJidsSameUser(jid, sock.user?.lid));
}

/** Answers group messages that reply to the bot or @mention it. */
async function handleIncoming(msg) {
  const chat = msg.key.remoteJid ?? "";
  if (!ready || !groupJid || msg.key.fromMe) return;
  const privateChat = chat.endsWith("@s.whatsapp.net") || chat.endsWith("@lid");
  if (chat !== groupJid && !privateChat) return; // other groups, status updates, channels
  // Disappearing / view-once messages wrap the real content one level deeper.
  const m = msg.message?.ephemeralMessage?.message ?? msg.message?.viewOnceMessageV2?.message ?? msg.message;
  // Text lives in different fields: plain text, text with reply/mention, or the caption of an image or video.
  const text = (m?.conversation ?? m?.extendedTextMessage?.text ?? m?.imageMessage?.caption ?? m?.videoMessage?.caption ?? "").trim();
  const ctx = Object.values(m ?? {}).find((part) => part?.contextInfo)?.contextInfo;
  if (!text && !m?.imageMessage) return;
  // In the group only replies to the bot and @mentions count; in a private chat every message does.
  const repliedToBot = isMe(ctx?.participant);
  const mentionedBot = (ctx?.mentionedJid ?? []).some(isMe);
  if (!privateChat && !repliedToBot && !mentionedBot) return;

  // Senders are often LIDs; the phone-number form is in the ...Alt / ...Pn fields.
  const pn = [msg.key.participantAlt, msg.key.participantPn, msg.key.participant, msg.key.remoteJidAlt, chat]
    .find((j) => j?.endsWith("@s.whatsapp.net"));
  const senderKey = (privateChat ? chat : msg.key.participant) ?? pn ?? "unknown";
  console.log(`Reply requested by ${msg.pushName ?? senderKey}`);
  scheduleReply(senderKey, () => respond(msg, m, ctx, text, repliedToBot, pn, senderKey, privateChat));
}

// One waiting reply per person: messages sent in quick succession are not dropped,
// the newest one gets answered as soon as the short per-person pause is over.
const pending = new Map();
function scheduleReply(senderKey, job) {
  const wait = replyDelay(senderKey);
  if (wait === null) return; // daily budget used up
  const waiting = pending.get(senderKey);
  if (waiting) {
    waiting.job = job;
    return;
  }
  const run = (j) => {
    markReplied(senderKey);
    j().catch((error) => console.error("Reply failed:", error));
  };
  if (wait === 0) return run(job);
  const entry = { job };
  pending.set(senderKey, entry);
  setTimeout(() => {
    pending.delete(senderKey);
    run(entry.job);
  }, wait);
}

async function respond(msg, m, ctx, text, repliedToBot, pn, senderKey, privateChat) {
  const quoted = repliedToBot
    ? (ctx?.quotedMessage?.conversation ?? ctx?.quotedMessage?.extendedTextMessage?.text ?? null)
    : null;
  // Screenshots and photos go to Claude too, so the bot can comment on what it sees.
  let image = null;
  if (m.imageMessage) {
    try {
      const buffer = await downloadMediaMessage({ ...msg, message: m }, "buffer", {});
      image = { data: buffer.toString("base64"), mediaType: m.imageMessage.mimetype?.split(";")[0] ?? "image/jpeg" };
    } catch (error) {
      console.error("Image download failed:", error.message);
    }
  }
  const result = await answer({
    senderKey,
    senderNumber: pn?.split("@")[0],
    pushName: msg.pushName,
    text,
    quoted,
    image,
    privateChat,
  });
  if (!result) return;
  const { reply, forward, sender } = result;
  if (DRY_RUN) console.log(`[dry run reply]\n${reply}\n`);
  else await sock.sendMessage(msg.key.remoteJid, { text: reply }, { quoted: msg });

  // Suggestions are passed on to the WG boss in a private chat.
  for (const number of forward) {
    const note = `📮 Vorschlag von ${sender}${privateChat ? " (privat an den Bot)" : " (aus der Gruppe)"}:\n„${text}“`;
    console.log(`Forwarding suggestion from ${sender}`);
    if (DRY_RUN) console.log(`[dry run forward to ${number}]\n${note}\n`);
    else await sock.sendMessage(`${number}@s.whatsapp.net`, { text: note });
  }
}

async function post(messages) {
  for (const m of messages) {
    if (m.text) {
      if (DRY_RUN) console.log(`[dry run]\n${m.text}\n`);
      else await sock.sendMessage(groupJid, { text: m.text });
    }
    if (m.document) {
      // Only files from the bot's own files/ folder, never arbitrary paths
      const path = fileURLToPath(new URL(`./files/${encodeURIComponent(m.document.file.split(/[\\/]/).pop())}`, import.meta.url));
      if (DRY_RUN) console.log(`[dry run document] ${path}`);
      else if (!fs.existsSync(path)) console.error(`Attachment missing: ${path}`);
      else {
        await new Promise((r) => setTimeout(r, 1500));
        await sock.sendMessage(groupJid, {
          document: fs.readFileSync(path),
          mimetype: m.document.fileName.endsWith(".pdf") ? "application/pdf" : "application/octet-stream",
          fileName: m.document.fileName,
        });
      }
    }
    await m.done();
    await new Promise((r) => setTimeout(r, 1500)); // don't fire messages in a burst
  }
}

/** Runs a job unless WhatsApp isn't ready or it's night; errors are logged, not fatal. */
function every(ms, job) {
  const run = async () => {
    if ((ready && groupJid) || DRY_RUN) {
      if (!quietHours()) {
        try {
          await post(await job());
        } catch (error) {
          console.error("Job failed:", error);
        }
      }
    }
    setTimeout(run, ms);
  };
  setTimeout(run, 5000);
}

if (DRY_RUN) console.log("Dry run: nothing is sent and WhatsApp is not used");
else await connect();
every(OUTBOX_EVERY, outboxMessages);
every(REMINDERS_EVERY, reminderMessages);
