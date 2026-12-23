// vendored from obsidian-kit@0.164.2, src/obsidian/external-link-icon.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Das Pfeilsymbol externer Links aus Obsidians eigenem Paket als data:-URL, für `externalLinkIconCss` (`pure/print-css`).
//
// Herkunft: obsidian-paperize `src/obsidian/export-desktop.ts` `loadExternalLinkIcon` (Commit 93a834b). Unterschiede, je mit Grund:
//   1. **Port statt `activeWindow.fetch` im Körper:** `fetch` und die Basis-URL sind Parameter (Vorgabe `activeWindow.fetch` und `activeDocument.baseURI`), damit der Test
//      ohne Obsidian läuft; Paperize hatte keinen Test für das Laden.
//   2. **Frist über `withTimeout` des Kits** mit dem Zeitgeber `ClockPort` (Paperize hatte einen eigenen `withTimeout`, der nach der Frist `null` lieferte); Vorgabe 15 000 ms wie dort.
//   3. **Der Typ kommt aus `imageMime`** (`pure/image-source`: `image/*`-Header, dann die Bytes, dann die Endung `.svg`), nicht fest als `image/svg+xml`. Gilt am Ende etwas anderes als
//      `image/svg+xml` oder `image/png` (eine Fehlerseite mit Status 200), ergibt es `null`: `externalLinkIconCss` lehnte es ohnehin ab, und ein Symbol aus einer Fehlerseite ist keines.
// Keine Meldung, kein `console`: `null` heißt „nicht zu holen“, der Aufrufer behält die Lücke wie ohne Symbol und entscheidet, ob er es sagt.

import { realClock, type ClockPort } from "./clock";
import { withTimeout } from "../kit/timeout";
import { bytesToBase64 } from "../kit/data-url";
import { imageMime } from "../kit/image-source";

export const EXTERNAL_LINK_ICON_TIMEOUT_MS = 15000;

/** Relativ zur Basis des Dokuments; Obsidian liefert das Symbol aus seinem App-Paket. */
const ICON_PATH = "./public/external-link.svg";

export interface ExternalLinkIconAnswer { ok: boolean; bytes: Uint8Array; contentType: string }

export interface ExternalLinkIconOptions {
  /** Frist in Millisekunden; Vorgabe 15 000. */
  timeoutMs?: number;
  /** Holt `url`; Vorgabe `activeWindow.fetch`. */
  fetchLocal?: (url: string) => Promise<ExternalLinkIconAnswer>;
  /** Basis der relativen URL; Vorgabe `activeDocument.baseURI`. */
  baseUri?: string;
  clock?: ClockPort;
}

async function defaultFetch(url: string): Promise<ExternalLinkIconAnswer> {
  const res = await activeWindow.fetch(url);
  return { ok: res.ok, bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "" };
}

/** Das Symbol des externen Links als `data:image/svg+xml;base64,…` (oder `data:image/png;base64,…`); `null`, wenn es sich nicht holen lässt (Fehler, Status ohne 2xx, Frist, anderer Typ). Wirft nie. */
export async function loadExternalLinkIcon(opts: ExternalLinkIconOptions = {}): Promise<string | null> {
  try {
    const fetchLocal = opts.fetchLocal ?? defaultFetch;
    const url = new URL(ICON_PATH, opts.baseUri ?? activeDocument.baseURI).href;
    const got = await withTimeout(fetchLocal(url), opts.timeoutMs ?? EXTERNAL_LINK_ICON_TIMEOUT_MS, opts.clock ?? realClock);
    if (got.timedOut || !got.value.ok) return null;
    const mime = imageMime(got.value.contentType, got.value.bytes, url);
    if (mime !== "image/svg+xml" && mime !== "image/png") return null;
    return `data:${mime};base64,${bytesToBase64(got.value.bytes)}`;
  } catch {
    return null;
  }
}
