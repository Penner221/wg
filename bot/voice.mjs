// Turns fixed facts into a short message in the bot's rude tone.
// The AI only writes the one-liner; deadlines and amounts are appended as fixed text,
// so a creative model can never get the facts wrong.
import Anthropic from "@anthropic-ai/sdk";

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
const MODEL = "claude-haiku-5-5";

const TONES = [
  "Sachlich und direkt, ohne Beleidigung.",
  "Frech und spöttisch, leichte Beleidigungen wie 'Faulpelz' oder 'du Schnarchnase' sind ok.",
  "Richtig derb und beleidigend, wie ein genervter Mitbewohner: 'du Penner', 'du faules Stück', 'beweg deinen Arsch'.",
];

const SYSTEM = `Du bist der Putzplan-Bot einer 5er-WG und schreibst Nachrichten in die WhatsApp-Gruppe.
Schreib genau EINE kurze Nachricht auf Deutsch (höchstens 2 Sätze, Umgangssprache, keine Hashtags, höchstens ein Emoji).
Nicht krampfhaft witzig, eher genervt und direkt. Beleidige nur wegen Faulheit, Dreck und verpasster Aufgaben,
niemals wegen Aussehen, Herkunft, Geschlecht, Sexualität, Gesundheit oder Familie.
Nenne keine Uhrzeiten, Fristen oder Geldbeträge, die werden automatisch angehängt.
Gib nur den Nachrichtentext aus, ohne Anführungszeichen.`;

/** Asks Claude for one line; returns the fallback when no key is set or anything goes wrong. */
export async function rudeLine(situation, roastLevel, fallback) {
  if (!client) return fallback;
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1000,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Ton: ${TONES[roastLevel] ?? TONES[2]}\nSituation: ${situation}`,
        },
      ],
    });
    if (response.stop_reason === "refusal") return fallback;
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim()
      .replace(/^["„“]|["“”]$/g, "");
    return text || fallback;
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error(`Claude API error ${error.status}:`, error.message);
    } else {
      console.error("Claude request failed:", error);
    }
    return fallback;
  }
}
