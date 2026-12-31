// vendored from obsidian-kit@0.174.0, src/pure/parked-address.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// parked-address.ts — solange eine Notiz gezeichnet wird, führt keine Netz-Adresse in ihrem Text ins Netz: Vor den Rechnernamen kommt einer, den es nicht geben kann, danach geht er wieder weg.
//
// Warum im Text: WebKit (iPhone, iPad) ruft eine Bildadresse in dem Augenblick ab, in dem `src` gesetzt wird. Ein Beobachter am DOM kommt immer zu spät (gemessen 2026-12-25 am iPhone: 5 von 5 Netzbildern abgerufen, am Mac 0).
// Warum jede Adresse und nicht nur die der Bilder: Was ein Bild ist, liest jeder Markdown-Leser etwas anders. Der beste Leser hier (code-kit `safe-markdown`) übersah gegen den von Obsidian noch jedes elfte Zufallsbild (s3-code-2, 2026-12-25).
//   Hier entscheidet nur das Schema `http:`/`https:`, auch mit Entitäten, Escapes oder Umbrüchen darin; ob es in einem Bild, einem Link, in Code oder im Fließtext steht, ist gleich. Was es ist, sagt erst der gebaute Baum
//   (`obsidian/render-remote-block`).
// Warum diese Adresse: `999.999.999.999` ist als Zahlenadresse ungültig, der Browser löst sie gar nicht erst auf: keine Anfrage, kein Nachschlagen, auch nicht auf dem eigenen Gerät (WebKit gemessen: `new URL` wirft, das Bild meldet sofort `error`).
//   Für Obsidian bleibt es eine Adresse mit `https://`, Links und nackte Adressen werden also gelesen wie immer.

const PIXEL = ";base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** Ein Pixel als Ersatzquelle eines Bildes: ohne Quelle meldet es nie `load`, und Obsidians Zeichner wartet bis zur Frist (gemessen 2026-12-23: `render.timeout` 10 s). */
export const BLANK_IMAGE = `data:image/gif${PIXEL}`;

/** Das Merkwort in jeder Ersatzadresse, in jeder Sitzung ein anderes: Eine Notiz, die es selbst enthielte, verlöre beim Zurücksetzen Text und könnte sich damit eine ladende Adresse bauen (`u<Merkwort>rl(https://…)`, review-3, Urteil 92).
 *  Kleinbuchstaben und Ziffern, weil es in einer zerfallenen Marke als Attributname steht. */
export const PARK_MARK = `okit${Array.from({ length: 12 }, () => Math.floor(Math.random() * 36).toString(36)).join("")}`;
const DOTTED = `999.999.999.999/${PARK_MARK}/`;
/** Dasselbe ohne Punkt: eine Zahl über 2^32. Obsidian verlinkt eine nackte Adresse nur mit einem Punkt im Rechnernamen, `https://localhost:3000` soll also auch mit der Ersatzadresse Text bleiben. */
const PLAIN = `99999999999/${PARK_MARK}/`;

/** Was in HTML zwischen den Buchstaben eines Schemas stehen darf, ohne es zu ändern: Tabulator und Umbruch, auch als Entität. Nach einem Umbruch dazu der Zeilenanfang in Zitat und Liste, denn den nimmt der Markdown-Leser weg. Ein Tabulator passt nur auf die erste Klammer: stünde er auch in der zweiten, verdoppelte jeder weitere die Zeit. */
const GAP = "(?:[\\t\\r\\n][ >]*|&(?:amp;)*(?:#0*(?:9|10|13)|#x0*[9ad]|Tab|NewLine);?)*";
/** Ein Buchstabe, wie ihn Markdown (`\:`), HTML (`&#104;`, auch doppelt) und CSS (`\68 `) schreiben. */
const letter = (c: string): string => {
  const codes = c === ":" ? [58] : [c.charCodeAt(0), c.toUpperCase().charCodeAt(0)];
  const hex = codes.map((n) => n.toString(16)).join("|");
  return `(?:\\\\?${c}|&(?:amp;)*(?:#0*(?:${codes.join("|")})|#x0*(?:${hex})${c === ":" ? "|colon" : ""});?|\\\\0{0,4}(?:${hex})[ \\t\\n]?)`;
};
const SCHEME = [...["h", "t", "t", "p"].map(letter), `(?:${letter("s")}${GAP})?${letter(":")}`].join(GAP);
/** Was stehen bleibt: ein Namensraum (`xmlns="http://www.w3.org/2000/svg"`, auch in einem `data:`-Bild), denn er lädt nie, und ohne ihn ist das Bild keines; und der Anfang eingebetteter Daten, die mit `//` weitergehen wie MP3 ohne Kopf
 *  (`data:audio/mpeg;base64,//uQ…`). */
const KEEP = "xmlns(?::[\\w-]+)?\\s*=\\s*(?:[\"']|\\\\[\"']|%2[27]|&quot;|&#39;)?https?:|data:(?:audio|video|image|font)/[\\w.+-]+(?:;[\\w=.+-]+)*,(?=//)";
/** Ein Zeichen, das der Browser hinter `https:` nicht als Leerraum liest. `\S` wäre zu eng: U+FEFF ist für JavaScript Leerraum, der Browser streicht es aus dem Rechnernamen und lädt (WebKit, Urteil 92). */
const INK = "[^ \\t\\r\\n\\f\\v]";
/** `//rechner` ohne Schema führt ins Netz, wo die App selbst unter `http:` läuft (Android). */
const ADDRESS = new RegExp(`${KEEP}|(${SCHEME})(?=${INK}|[\\t\\r\\n][\\s>]*\\S)|[("'=<\\s,;](?=//[^ \\t\\r\\n\\f\\v/])`, "gi");
/** Beginnt hier `//rechner`? Gruppe 1: der Name, wie Obsidian ihn an einer nackten Adresse liest; ein Punkt genügt ihm, dahinter darf ein Umlaut kommen (`www.österreich.at`).
 *  Steht hinter dem einzigen Punkt nichts mehr im selben Absatz, Listenpunkt oder Feld (`Öffne https://localhost.`), verlinkt er nicht (an seinem Leser gemessen, 1.16.2). */
const HOST = /\/\/(?:((?:[a-z0-9_-]+\.){2,}[a-z0-9_-]*|[a-z0-9_-]+\.(?:[a-z0-9_-]+|(?!\.|\*\*|$|[ \t]*\||\r?\n\s*(?:\n|$|[-*+] |\d+[.)] ))))|[\p{L}\p{N}])/iuy;
/** Ein Rahmen trägt ein ganzes Dokument, auch als `data:`-Adresse, in der niemand mehr nach Netz-Adressen sieht. Er bekommt eine leere Quelle vor seine eigene (HTML nimmt bei doppelten Attributen das erste); dahinter steht, wohin er führte. */
const FRAME = /<iframe(?=([\s/>][\s\S]{0,1000}))/gi;
const FRAME_SOURCE = `about:blank?${PARK_MARK}-`;
/** Im Ziel eines Links steht der Leerraum kodiert. */
const PARKED_FRAME = new RegExp(`(?: |%20)src=about:blank\\?${PARK_MARK}-[^\\s;+>]*(?:;|\\+(?: |%20))`, "g");
const PARKED = new RegExp(`(?://)?(?:999\\.999\\.999\\.999|99999999999)/${PARK_MARK}/`, "g");

/** Der Text mit toten Adressen; {@link restoreAddresses} macht es rückgängig. Die Zahl der Zeilen bleibt. Auch Code wird geparkt: Was Code ist, weiß erst der gezeichnete Baum. */
export function parkAddresses(text: string): string {
  const framed = text.replace(FRAME, (whole, rest: string) => {
    const to = /^[^>]*?[\s/]src\s*=\s*["']?(https?:\/\/[\x21\x23-\x26\x28-\x3b\x3d\x3f-\x7e]+)/i.exec(rest.replace(/[\r\n][ \t>]*/g, " "))?.[1] ?? "";
    return `${whole} src=${FRAME_SOURCE}${encodeURIComponent(to)}${rest.startsWith("/") ? "+ " : ";"}`;
  });
  return framed.replace(ADDRESS, (whole, scheme: string | undefined, at: number) => {
    if (scheme === undefined && whole.length > 1) return whole;
    HOST.lastIndex = at + whole.length;
    const host = HOST.exec(framed);
    // Mit `//` nur, wo schon eine ganze Adresse steht: sonst läse Obsidian in `http:` allein plötzlich einen Link.
    if (host === null) return `${whole}${PLAIN}`;
    const linked = host[1] !== undefined && !host[1].split(".").slice(-2).join("").includes("_");
    return `${whole}//${linked ? DOTTED : PLAIN}`;
  });
}

export const holdsParked = (text: string): boolean => text.includes(DOTTED) || text.includes(PLAIN) || text.includes(FRAME_SOURCE);
export const restoreAddresses = (text: string): string => text.replace(PARKED, "").replace(PARKED_FRAME, "");

/** Wohin ein geparkter Rahmen mit der Quelle `src` führte (leer, wenn das nicht lesbar war); `null`, wenn er keiner ist. */
export const parkedFrame = (src: string): string | null => (src.startsWith(FRAME_SOURCE) ? decodeURIComponent(src.slice(FRAME_SOURCE.length, -1)) : null);

/** Die Stellen in `text`, die {@link restoreAddresses} wegnimmt, `[von, bis)`. */
export const parkedRanges = (text: string): { from: number; to: number }[] => [...text.matchAll(PARKED), ...text.matchAll(PARKED_FRAME)].map((m) => ({ from: m.index, to: m.index + m[0].length })).sort((a, b) => a.from - b.from);
