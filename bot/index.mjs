// WhatsApp bot for the WG cleaning plan: posts app events and reminders into the group.
// First start: set WA_PAIR_NUMBER to get a pairing code, or scan the QR code shown in the log.
import makeWASocket, { Browsers, DisconnectReason, useMultiFileAuthState } from "baileys";
import { fileURLToPath } from "node:url";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { outboxMessages, quietHours, reminderMessages } from "./jobs.mjs";

const GROUP_NAME = process.env.WA_GROUP_NAME;
const PAIR_NUMBER = process.env.WA_PAIR_NUMBER; // digits only, e.g. 4915112345678
const DRY_RUN = process.env.DRY_RUN === "1"; // log messages instead of sending
const OUTBOX_EVERY = 30 * 1000;
const REMINDERS_EVERY = 15 * 60 * 1000;

let sock = null;
let groupJid = null;
let ready = false;

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(fileURLToPath(new URL("./auth", import.meta.url)));
  sock = makeWASocket({
    auth: state,
    logger: pino({ level: "warn" }),
    browser: Browsers.ubuntu("Putzplan-Bot"),
    markOnlineOnConnect: false,
  });
  sock.ev.on("creds.update", saveCreds);

  let pairingRequested = false;
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (PAIR_NUMBER && !pairingRequested) {
        pairingRequested = true;
        const code = await sock.requestPairingCode(PAIR_NUMBER);
        console.log(`\nPairing code: ${code}\nWhatsApp Business > Verknüpfte Geräte > Mit Telefonnummer verknüpfen\n`);
      } else if (!PAIR_NUMBER) {
        qrcode.generate(qr, { small: true });
      }
    }
    if (connection === "open") {
      console.log("WhatsApp connected");
      await findGroup();
      ready = true;
    }
    if (connection === "close") {
      ready = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error("Logged out. Delete bot/auth and pair again.");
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

async function post(messages) {
  for (const m of messages) {
    if (m.text) {
      if (DRY_RUN) console.log(`[dry run]\n${m.text}\n`);
      else await sock.sendMessage(groupJid, { text: m.text });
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
