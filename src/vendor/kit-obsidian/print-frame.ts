// vendored from obsidian-kit@0.161.1, src/obsidian/print-frame.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ein HTML-Dokument über den Druckdialog des Systems aus einem versteckten Sandbox-Rahmen drucken, mit Aufräumen. NUR AM DESKTOP: auf iOS
 *  trifft `print()` eines Rahmens das Elterndokument, deshalb meldet der Baustein dort nur `onError`.
 *
 *  Der Rahmen führt keine Skripte aus (`sandbox` ohne `allow-scripts`; ein fertiger Rahmen mit anderem oder ohne `sandbox` wird abgelehnt). Netzquellen
 *  sperrt das nicht (Bilder, CSS, Schriften, `object`, `prefetch`, verschachtelte Rahmen samt deren Bildern): wer fremdes HTML druckt, gibt die CSP im
 *  HTML selbst vorn mit (letterhead `CSP_PRINT_WEBVIEW`; gemessen in Obsidian 1.15.1: damit kein Abruf).
 *
 *  Ein fertiger Rahmen braucht sein `sandbox` VOR dem Laden: das Attribut wirkt erst bei der nächsten Navigation. Wird es einem schon geladenen
 *  Rahmen nachträglich gesetzt, nimmt die Prüfung ihn an, obwohl sein Inhalt ungesandboxt lief.
 *
 *  Träger: letterhead `obsidian/html-engine.ts` (`doPrint`, Vorlage) und slide-deck `obsidian/export.ts` (`printViaIframe`). Angeglichen ohne
 *  Grund zur Abweichung: slide-deck druckte nach festen 200 ms statt nach `load` (ein Zeitgeber hofft nur, dass die Bilder liegen) und hatte
 *  keinen Schutz gegen einen zweiten Druck. Mit Grund bleibt slide-decks Rahmenbau (deck-core, wartet schon auf Laden und Schriften): der
 *  Baustein nimmt einen fertigen Rahmen oder HTML. */

import { Platform } from "obsidian";

export const PRINT_FRAME_CLASS = "okit-print-frame";

/** Markiert die Rahmen dieser Kopie des Moduls: jedes Plugin bündelt seine eigene und darf den laufenden Druck eines anderen nicht wegräumen. */
const OWNER_ATTRIBUTE = "data-okit-owner";
const OWNER = Math.random().toString(36).slice(2);

/** Gehört ins Stylesheet des Plugins: der selbst gebaute Rahmen steht neben dem Bild, nicht verborgen (ein verborgener Rahmen druckt leer). */
export const PRINT_FRAME_CSS = `
.okit-print-frame {
  position: fixed;
  left: -9999px;
  top: 0;
  width: 1px;
  height: 1px;
  border: 0;
}
`;

export interface PrintFrameOptions {
  /** Das Dokument, an dem Rahmen und Fenstertitel hängen; Vorgabe `activeDocument`, einmal gegriffen (Popout). */
  doc?: Document;
  /** Vorschlag für den Dateinamen im Dialog. Er kommt aus dem Titel des Fensters, nicht aus dem `<title>` des Rahmens; der Titel wird
   *  für die Dauer des Drucks getauscht. */
  filename?: string;
  /** Der Druck ließ sich nicht starten; der Aufrufer zeigt seine Meldung. */
  onError: (error: unknown) => void;
  /** Bei einem fertigen Rahmen: wie er wieder entfernt wird (Vorgabe `frame.remove()`). */
  dispose?: () => void;
  /** Netz für Plattformen ohne `afterprint`; Vorgabe 60 s. */
  safetyMs?: number;
}

/** Das Aufräumen des laufenden Drucks. Ein zweiter Druck beendet den ersten ganz: sonst merkte er sich den Titel des ersten als
 *  „vorherigen“, und dessen Netz setzte ihn mitten im zweiten zurück. */
let activeCleanup: (() => void) | null = null;

/** Druckt `source`: HTML (der Rahmen wird gebaut, gedruckt nach seinem `load`) oder ein fertig geladener Rahmen mit
 *  `sandbox="allow-same-origin allow-modals"` (sofort). Wirft nicht; das Ergebnis bricht ab und räumt auf. */
export function printViaFrame(source: string | HTMLIFrameElement, options: PrintFrameOptions): () => void {
  if (!Platform.isDesktopApp) {
    options.onError(new Error("printing from a frame works on desktop only"));
    return () => {};
  }
  if (typeof source !== "string") {
    const sandbox = source.getAttribute("sandbox");
    // Die Tokens gelten ohne Groß/Klein (HTML-Spezifikation): `Allow-Scripts` erlaubte Skripte genauso.
    if (sandbox === null || sandbox.toLowerCase().split(/\s+/).includes("allow-scripts")) {
      options.onError(new Error("print frame must be sandboxed without allow-scripts"));
      return () => {};
    }
  }
  activeCleanup?.();
  const doc = options.doc ?? activeDocument;
  const view = doc.defaultView ?? window;
  let frame: HTMLIFrameElement;
  let remove: () => void;
  if (typeof source === "string") {
    for (const stale of Array.from(doc.querySelectorAll(`iframe.${PRINT_FRAME_CLASS}[${OWNER_ATTRIBUTE}="${OWNER}"]`))) stale.remove();
    const built = createEl("iframe");
    built.setAttribute("class", PRINT_FRAME_CLASS);
    built.setAttribute("sandbox", "allow-same-origin allow-modals");
    built.setAttribute(OWNER_ATTRIBUTE, OWNER);
    // `srcdoc` VOR dem Einhängen: ein Rahmen ohne ihn lädt zuerst about:blank und meldet dafür `load`.
    built.srcdoc = source;
    frame = built;
    remove = () => built.remove();
  } else {
    frame = source;
    remove = options.dispose ?? (() => source.remove());
  }

  const previousTitle = doc.title;
  if (options.filename) doc.title = options.filename;

  let done = false;
  const cleanup = (): void => {
    if (done) return;
    done = true;
    view.clearTimeout(timer);
    if (options.filename) doc.title = previousTitle;
    remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  activeCleanup = cleanup;

  const print = (): void => {
    if (done) return;
    try {
      const win = frame.contentWindow;
      if (!win) throw new Error("print frame has no content window");
      // `afterprint` feuert am gedruckten Fenster, dem des Rahmens.
      win.addEventListener("afterprint", cleanup);
      win.focus();
      win.print();
    } catch (error) {
      options.onError(error);
      cleanup();
    }
  };

  const timer = view.setTimeout(cleanup, options.safetyMs ?? 60_000);
  if (typeof source === "string") {
    frame.addEventListener("load", print, { once: true });
    doc.body.appendChild(frame);
  } else {
    print();
  }
  return cleanup;
}
