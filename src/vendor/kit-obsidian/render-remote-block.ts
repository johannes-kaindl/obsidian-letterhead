// vendored from obsidian-kit@0.174.0, src/obsidian/render-remote-block.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// render-remote-block.ts — eine Notiz für einen Export zeichnen, ohne dass der Browser dabei eine Netz-Adresse abruft. `withRenderedNote({ …, remote: "block" })` schaltet es ein; dieses Modul trägt die Regeln.
//
// Warum: Gezeichnet wird am Dokument, dort lädt der Browser jede Adresse, sobald das Element steht. Gemessen 2026-12-23 (Obsidian 1.16.2, lokaler Server): 21 von 21 Adressen ohne Schutz. Ein Export über viele fremde Notizen ruft damit
// lauter Seiten auf, die niemand angesehen hat (Zählpixel). Herkunft: `apps/hypertext-exporter/obsidian/render.ts` (Welle 50, Urteile 16 und 17), gehoben für epub-exporter.
//
// Drei Schritte:
//   (1) Im TEXT macht `pure/parked-address` jede Adresse tot, ohne zu fragen, was sie ist. Kein Textleser entscheidet, was Bild, Marke, Formel oder Code ist: Daran ist jede frühere Fassung gescheitert (zuletzt an einem Zaun, den Obsidian nicht als
//       einen las, review-3, 2026-12-25).
//   (2) Am GEBAUTEN BAUM räumt {@link settleBuilt} auf, in derselben Aufgabe, in der Obsidian ihn einhängt, und vor jedem anderen Nachbearbeiter (`render-note`, Port `render`): Medien bekommen ihre Ersatzquelle, ladende Diagramme werden
//       Text, Rahmen werden Links, Bases verlieren Titelbilder aus dem Netz (`render-remote-bases`). Alle übrigen Adressen kommen zurück, bevor Mermaid, MathJax, die Code-Färbung oder ein anderes Plugin den Text liest. Eingebettete Notizen, in denen etwas lädt, gehen denselben Weg (`render-remote-embeds`).
//       Diagramme prüft {@link holdDiagrams} dazu überall, wo Obsidian sie unter dem Host zeichnet, auch in Einbettungen, die es selbst liest.
//   (3) Was danach noch entsteht (Renderer, andere Plugins), nimmt ein Beobachter am Host weg ({@link watchRemote}). Er läuft als Mikroaufgabe nach dem Einfügen und kommt in Chromium dem Laden zuvor (gemessen an `<img>`, `<video>`, `<audio>`,
//       `source`, `srcset`), in WebKit (iPhone, iPad) nicht: dort zählen nur (1) und (2).
//
// Der Verbraucher entscheidet, was an der Stelle eines Netzbildes steht: {@link takeParkedAddress} gibt die geparkte Adresse her. Wer es übergeht, behält ein leeres Bild ({@link BLANK_IMAGE}).
//
// Formeln bleiben Formeln: Was in ihnen lädt, nimmt ein Wächter an MathJax heraus, bevor es im Baum steht (`render-remote-math`). Nur wo er sich nicht aufstellen lässt, wird jede Formel mit einem Befehl Text.
//
// Grenzen: In WebKit lädt, was ein anderes Plugin beim Zeichnen selbst mit einer Netz-Adresse einsetzt (aus einem Zaun, den nur es versteht, oder aus eigenen Daten), und was in einer eingebetteten Datei steht, die weder Notiz noch Base ist (Canvas).
// Auf Android gibt Obsidian Dateien aus dem Vault als `http://localhost/_capacitor_file_/…` her: Jedes eigene Bild gilt hier dann als Netzbild und fällt weg (gelesen und nachgestellt, nicht am Gerät gemessen; Urteil 92, treue-2). Der Wächter in code-kit kennt noch keinen eigenen Adressanfang.
// `dom-guard` taugt hier nicht: Er ist für Modelltext, und sein zweiter Durchgang nimmt auch lokale Bildquellen weg.
import { MarkdownPreviewRenderer, type MarkdownPostProcessor } from "obsidian";
import { imageSourceKind } from "../kit/image-source";
import { BLANK_IMAGE, holdsParked, PARK_MARK, parkAddresses, parkedFrame, parkedRanges, restoreAddresses } from "../kit/parked-address";
import { decodeEntities } from "../kit/decode-entities";
import { isLocalRef, mermaidLoadsRemote as mermaidMayLoad } from "../kit/safe-markdown";
import { DEFAULT_DOM_LOCAL_SCHEMES, neutralizeRemoteResourcesInTree } from "../kit/remote-resources";

const PARKED_PREFIX = "data-okit-remote-";

const firstUrl = (text: string): string => /(?:https?:)?\/\/[^\s"'()<>,]+/i.exec(text)?.[0] ?? text.slice(0, 200);
/** Was Obsidians Zeichner aus dem Text eines Diagramms liest: Zeichen dürfen dort auch als `#92;` oder `#amp;` stehen. */
const diagramText = (source: string): string => decodeEntities(source.replace(/#(\w{1,32});/g, (_, name: string) => (/^\d+$/.test(name) ? `&#${name};` : `&${name};`)), 'html');

/** Könnte das Diagramm beim Zeichnen etwas laden? Die Prüfung aus code-kit; im Zweifel ja. Eine Adresse, die nur als Text oder hinter `click` steht, zählt nicht, solange nichts im Diagramm ein Bild aufnimmt. `body` ist der Text des Codeblocks.
 *  `guardedMath` nur, wenn der Wächter an MathJax steht (`guardMath`) und bis nach dem Zeichnen bleibt: Dann zählt ein Befehl in einer Formel nicht. Ohne die Angabe zählt jeder. */
export function mermaidLoadsRemote(body: string, opts: { guardedMath?: boolean } = {}): boolean {
  return mermaidMayLoad(body, { links: true, guardedMath: opts.guardedMath === true });
}

/** Was mit einer Netz-Adresse in derselben Notiz laden könnte: ein Bild (nicht `![[…]]`), eine HTML-Marke, ein Diagramm, ein Formelbefehl. Ein Link allein lädt nichts. */
const MAY_LOAD = /mermaid|!\[(?!\[[^[\]\n]*\]\](?![([]))|<[a-z][\w-]*[\s/>]|\\[a-z]/i;
/** Worin eine Adresse stehen kann, ohne dass der Text eine zeigt: eine Marke (JSON im Symbol eines Callouts), ein Diagramm (YAML), eine Base (sie holt die Adresse aus anderen Notizen), ein Zaun, dessen Sprache verschlüsselt ist (`mer&#109;aid`). */
const MAY_HIDE = /<[a-z][\w-]*[\s/>]|(?:`{3}|~{3})[^\n]*(?:[&\\]|mermaid|base)/i;

/** Lädt beim Zeichnen von `markdown` womöglich etwas aus dem Netz? Im Zweifel ja: Danach entscheidet sich, ob Obsidian eine Einbettung ohne Aufsicht zeichnen darf. Eingebettete Notizen zählen nicht mit. */
export const mayLoadRemote = (markdown: string): boolean => MAY_HIDE.test(markdown) || (MAY_LOAD.test(markdown) && parkAddresses(markdown) !== markdown);

const PARKED_SLOTS: ReadonlyArray<readonly [selector: string, attr: 'src' | 'poster']> = [['img, video, audio, video source, audio source', 'src'], ['video', 'poster']];

/** Nimmt die Ersatzadressen aus dem Text unter `root`, auch wo ein Plugin eine Adresse auf mehrere Elemente verteilt hat. */
function restoreText(root: Element): void {
  const nodes: Text[] = [];
  const collect = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) nodes.push(child as Text);
      else if (child.nodeType === 8) (child as Comment).data = restoreAddresses((child as Comment).data);
      else collect(child);
    }
  };
  collect(root);
  const ranges = parkedRanges(nodes.map((n) => n.data).join(''));
  let start = 0;
  let k = 0;
  for (const node of nodes) {
    const end = start + node.data.length;
    let kept = '';
    let at = start;
    for (; k < ranges.length; k++) {
      const { from, to } = ranges[k] ?? { from: Infinity, to: Infinity };
      if (from >= end) break;
      if (from > at) kept += node.data.slice(at - start, from - start);
      at = Math.min(to, end);
      if (to > end) break;
    }
    const whole = kept + node.data.slice(at - start);
    start = end;
    if (whole !== node.data) node.data = whole;
  }
}

/** Attribute, die mit einer Netz-Adresse nichts laden (CSS darunter hat {@link blockRemote} schon gelesen). Nur hier und in {@link revive} kommt sie zurück: Eine Liste der ladenden wäre nie vollständig (`srcdoc`). */
const CALM_ATTR = /^(?:alt|title|id|class|name|label|value|placeholder|summary|abbr|cite|datetime|lang|xmlns(?::.*)?|aria-.*|data-.*|style|fill|stroke|mask|filter|clip-path|cursor|marker(?:-.*)?)$/i;

/** Der Wert von `name` mit den Adressen der Notiz; `null`, wenn er damit laden würde. */
function revive(el: Element, name: string, value: string): string | null {
  const whole = restoreAddresses(value);
  if (CALM_ATTR.test(name)) return whole;
  if (/^(?:xlink:)?href$/i.test(name) && /^(?:a|area)$/i.test(el.localName)) return whole;
  if (/^src$/i.test(name) && /^(?:span|div)$/i.test(el.localName)) return whole; // das Ziel einer Einbettung
  return /^\s*data:image\//i.test(whole) && !/^srcset$/i.test(name) ? whole : null;
}

/** In einer Marke mit einer verirrten Quote zerfällt die tote Adresse in Attributnamen. */
const PARKED_AS_NAME = new RegExp(`999\\.999\\.999\\.999|99999999999|^${PARK_MARK}$`);

/** Überall steht wieder die Adresse der Notiz. Was damit noch laden würde, nimmt vorher {@link blockRemote} weg, und was der nicht kennt, verliert sein Attribut. `onRemoved` nennt beides, `onFrame` läuft je Rahmen, der dabei wegfiel. */
export function settleRemote(root: HTMLElement, onRemoved: (ref: string) => void, onFrame: () => void = () => undefined): void {
  blockRemote(root, onRemoved, onFrame);
  if (!root.outerHTML.includes(PARK_MARK) && !holdsParked(root.textContent ?? '')) return;
  restoreText(root);
  for (const el of Array.from(root.querySelectorAll('*'))) {
    for (const name of el.getAttributeNames()) {
      if (PARKED_AS_NAME.test(name)) el.removeAttribute(name);
      const value = el.getAttribute(name) ?? '';
      if (!holdsParked(value)) continue;
      const whole = revive(el, name, value);
      if (whole !== null) el.setAttribute(name, whole);
      else {
        el.removeAttribute(name);
        onRemoved(firstUrl(restoreAddresses(value)));
      }
    }
  }
  // Mit den Adressen der Notiz noch einmal, in derselben Aufgabe: Was erst ohne die tote Stelle etwas lädt, hat der erste Durchgang nicht gesehen.
  blockRemote(root, onRemoved, onFrame);
}

/** Ohne den Wächter an MathJax (`render-remote-math`): Jede Formel mit einem Befehl wird Quelltext, denn auch ein harmloser Name kann umgedeutet sein (`\def\href…` aus einer früheren Notiz). Obsidian liest das `innerHTML`, deshalb zählt auch, was in Marken darin steht. */
function formulasToSource(root: Element): boolean {
  let shown = false;
  for (const el of Array.from(root.querySelectorAll('.math:not(.is-loaded)'))) {
    const source = restoreAddresses(el.textContent ?? '');
    if (el.children.length === 0 && !source.includes('\\')) continue;
    const mark = el.classList.contains('math-block') ? '$$' : '$';
    el.removeAttribute('class');
    el.textContent = `${mark}${source}${mark}`;
    shown = true;
  }
  return shown;
}
/** Ein Diagramm setzt `$$…$$` und jeden Knoten der Klasse `math` als Formel. Mit einem Befehl darin darf es nur unter dem Wächter an MathJax gezeichnet werden (`guardMath`). */
export const diagramHasCommand = (source: string): boolean => /\$|math/i.test(diagramText(source)) && diagramText(source).includes('\\');

const ICON = '--callout-icon';
/** Was Obsidian als Symbol eines Callouts liest (1.16.2): in einfachen Anführungszeichen, als JSON oder unverändert. */
function iconSource(value: string): string {
  const text = restoreAddresses(value).trim();
  if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/\\'/g, "'");
  if (!text.startsWith('"')) return text;
  try {
    const read: unknown = JSON.parse(text);
    return typeof read === 'string' ? read : text;
  } catch {
    return text;
  }
}
/** Ein gezeichnetes Symbol braucht keine Verweise. Was einen trägt oder verschlüsselt ist, wird nicht weiter gedeutet. */
const ICON_RISK = /href|src|url|style|import|image-set|cross-fade|[\\&]/i;
const iconLoads = (value: string): boolean => { const icon = iconSource(value); return icon.startsWith('<svg') && ICON_RISK.test(icon); };

/** Obsidian baut aus dem Symbol eines Callouts nach diesem Blick ein echtes SVG. Eines, das etwas laden könnte, fällt weg; dann steht dort das Symbol des Themas. */
function settleIcons(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('[data-callout-icon]'))) if (iconLoads(el.getAttribute('data-callout-icon') ?? '')) el.removeAttribute('data-callout-icon');
  // Die Eigenschaft vererbt sich, sie kann an jedem Element stehen.
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('[style*="callout" i]'))) if (iconLoads(el.style.getPropertyValue(ICON))) el.style.removeProperty(ICON);
  for (const el of Array.from(root.querySelectorAll('style'))) if (/callout-icon/i.test(el.textContent ?? '') && ICON_RISK.test(el.textContent ?? '')) el.remove();
}

/** Was der erste Blick verändert hat. */
export interface Settled {
  /** So viele Diagramme wurden Text. */
  diagrams: number;
  /** So viele Bases-Ansichten zeigen keine Titelbilder. */
  covers: number;
  /** So viele Rahmen (`iframe`) wurden ein Link oder ein Hinweis. */
  frames: number;
  /** Formeln stehen als Quelltext da. */
  mathAsSource: boolean;
}
export interface SettleOptions {
  /** Steht der Wächter an MathJax? Ohne ihn wird jede Formel mit einem Befehl Quelltext. */
  mathGuarded: boolean;
  /** Der Text einer Base ohne Titelbilder aus dem Netz, `null`, wenn sie keine zeigt (`render-remote-bases`). */
  withoutCovers: (base: string) => { text: string; views: number } | null;
}

/** Der erste Blick auf den Baum, den Obsidian gerade gebaut hat (Schritt 2, siehe Kopf). Danach steht jede Adresse wieder da, und nichts davon lädt. */
export function settleBuilt(root: HTMLElement, opts: SettleOptions, onRemoved: (ref: string) => void): Settled {
  const mathAsSource = !opts.mathGuarded && formulasToSource(root);
  let diagrams = 0;
  for (const code of Array.from(root.querySelectorAll('code.language-mermaid'))) {
    const source = restoreAddresses(code.textContent ?? '');
    if (!mermaidLoadsRemote(source, { guardedMath: opts.mathGuarded }) && (opts.mathGuarded || !diagramHasCommand(source))) continue;
    code.classList.replace('language-mermaid', 'language-text');
    onRemoved(firstUrl(source));
    diagrams++;
  }
  let covers = 0;
  for (const code of Array.from(root.querySelectorAll('code.language-base'))) {
    const less = opts.withoutCovers(restoreAddresses(code.textContent ?? ''));
    if (less === null) continue;
    code.textContent = less.text;
    covers += less.views;
  }
  settleIcons(root);
  let frames = 0;
  for (const frame of Array.from(root.querySelectorAll('iframe'))) {
    const address = parkedFrame(frame.getAttribute('src') ?? '');
    if (address === null) continue;
    frames++;
    // Ohne lesbare Netz-Adresse (`data:`, eine Datei) sieht der Leser wenigstens, dass hier etwas fehlt.
    const note = address === '' ? '[iframe]' : createEl('a', { cls: 'external-link', href: address, text: address });
    if (frame.closest('p') !== null) frame.replaceWith(note);
    else {
      const line = createEl('p');
      line.append(note);
      frame.replaceWith(line);
    }
    if (address !== '') onRemoved(address);
  }
  settleRemote(root, onRemoved, () => { frames++; });
  return { diagrams, covers, frames, mathAsSource };
}

/** Ein Bild ohne eigene Quelle in einem `<picture>`, dessen Quellen alle aus dem Netz kommen: Die Adresse wandert an das Bild, es bekommt den Platzhalter. Sonst wartet Obsidian in einer eingebetteten Notiz auf das `load`
 *  eines Bildes, dem gerade die Quelle genommen wurde (gemessen 2026-12-24, Obsidian 1.16.2: 10 s bis zur Frist, ohne die Sperre nicht). */
function parkPictures(root: Element): void {
  const around = root.closest('picture');
  for (const picture of [...(around === null ? [] : [around]), ...Array.from(root.querySelectorAll('picture'))]) {
    const img = picture.querySelector('img');
    if (img === null || img.hasAttribute('src') || img.hasAttribute('srcset')) continue;
    const sources = Array.from(picture.querySelectorAll('source'));
    const sets = sources.map((s) => s.getAttribute('srcset') ?? s.getAttribute(`${PARKED_PREFIX}src`) ?? '').filter((set) => set.trim() !== '');
    const remotes = sets.map((set) => set.split(/[\s,]+/).find((t) => imageSourceKind(t) === 'remote'));
    const address = remotes[0];
    if (address === undefined || remotes.includes(undefined)) continue;
    for (const s of sources) { s.removeAttribute('srcset'); s.removeAttribute(`${PARKED_PREFIX}src`); }
    img.setAttribute(`${PARKED_PREFIX}src`, address);
    img.setAttribute('src', BLANK_IMAGE);
  }
}

/** Führt die Adresse sicher nicht ins Netz? Dieselbe Frage, die {@link neutralizeRemoteResourcesInTree} stellt. */
const isOwn = (address: string): boolean => isLocalRef(address, false, false, DEFAULT_DOM_LOCAL_SCHEMES);

/** Netz-Adressen der Medien unter `root` nach `data-okit-remote-*` legen, den Rest der Fernquellen entfernt das Kit. */
function blockRemote(root: Element, onRemoved: (ref: string) => void, onFrame: () => void): void {
  for (const [selector, attr] of PARKED_SLOTS) {
    for (const el of [root, ...Array.from(root.querySelectorAll(selector))]) {
      if (!el.matches(selector)) continue;
      const image = el.tagName === 'IMG';
      const set = image ? (el.getAttribute('srcset') ?? '') : '';
      const own = el.getAttribute(attr) ?? '';
      // Ein eigenes Bild, das nur im `srcset` eine Netz-Adresse nennt, bleibt mit seiner Quelle stehen (Urteil 49, fern-6).
      if (set !== '' && own !== '' && isOwn(own)) {
        const foreign = set.split(/[\s,]+/).find((t) => !isOwn(t));
        if (foreign !== undefined) {
          el.removeAttribute('srcset');
          onRemoved(restoreAddresses(foreign));
        }
        continue;
      }
      const value = imageSourceKind(own) === 'remote' ? own : (set.split(/[\s,]+/).find((t) => imageSourceKind(t) === 'remote') ?? '');
      if (value === '') continue;
      el.setAttribute(`${PARKED_PREFIX}${attr}`, value);
      if (image) {
        el.removeAttribute('srcset');
        el.setAttribute('src', BLANK_IMAGE);
      } else el.removeAttribute(attr);
    }
  }
  parkPictures(root);
  for (const r of neutralizeRemoteResourcesInTree(root).removed) {
    onRemoved(restoreAddresses(r.ref));
    if (r.tag === 'iframe') onFrame();
  }
}

/** Die geparkte Netz-Adresse eines Mediums (`null` ohne), wie die Notiz sie schreibt; das Merk-Attribut ist danach weg. */
export function takeParkedAddress(el: Element, attr: "src" | "poster" = "src"): string | null {
  const parked = el.getAttribute(`${PARKED_PREFIX}${attr}`);
  el.removeAttribute(`${PARKED_PREFIX}${attr}`);
  return parked;
}

export interface DiagramGuard {
  /** So viele Diagramme zeichnet Obsidian in der Notiz selbst, ohne die eingebetteten; `null`, solange der Baum nicht steht. */
  drawable(): number | null;
  stop(): void;
}

/**
 * Diagramme am gebauten Baum: Ein Diagramm lädt schon beim Zeichnen, außerhalb jedes Baums, den {@link watchRemote} sieht. Obsidian zeichnet jedes `code.language-mermaid` (gelesen an 1.12.4 und 1.16.2), gleich woher es stammt.
 * Dieser Nachbearbeiter läuft davor, auch in eingebetteten Notizen, und macht aus einem, das laden könnte, einen Codeblock.
 * Nachbearbeiter gelten für die ganze App: Ein Element, das schon anderswo im Dokument hängt, bleibt unberührt. Ein Stück, das noch nirgends hängt, zählt mit:
 * Obsidian bearbeitet jeden neuen Abschnitt einer Einbettung, bevor er in den Baum kommt. Zeichnet es währenddessen eine offene Notiz neu, steht dort ein ladendes Diagramm bis zum nächsten Zeichnen als Code.
 * `mathGuarded` sagt je Aufruf, ob der Wächter an MathJax gerade steht: Er wird erst nach der Anmeldung dieses Nachbearbeiters aufgestellt.
 */
export function holdDiagrams(host: HTMLElement, onRemoved: (ref: string) => void, mathGuarded: () => boolean = () => false): DiagramGuard {
  let left: number | null = null;
  const first: MarkdownPostProcessor = (el) => {
    if (el !== host && el.isConnected && !host.contains(el)) return;
    let kept = 0;
    for (const code of Array.from(el.querySelectorAll("code.language-mermaid"))) {
      const source = restoreAddresses(code.textContent ?? "");
      if (!mermaidLoadsRemote(source, { guardedMath: mathGuarded() })) { kept++; continue; }
      code.classList.replace("language-mermaid", "language-text");
      onRemoved(firstUrl(source));
    }
    if (el === host) left = kept;
  };
  MarkdownPreviewRenderer.registerPostProcessor(first, Number.NEGATIVE_INFINITY);
  return { drawable: () => left, stop: () => { MarkdownPreviewRenderer.unregisterPostProcessor(first); } };
}

/** Schritt 3: nimmt unter `host` jede Netz-Adresse weg, sobald sie dort steht, auch eine später gesetzte. `onFrame` läuft je weggenommenem Rahmen. Die Rückgabe meldet den Beobachter ab. */
export function watchRemote(host: HTMLElement, onRemoved: (ref: string) => void, onFrame: () => void = () => undefined): () => void {
  const clean = (el: Element): void => {
    try {
      blockRemote(el, onRemoved, onFrame);
    } catch {
      // Lieber ein fehlender Block als eine Anfrage; der Host selbst bleibt, leer.
      if (el === host) host.replaceChildren();
      else el.remove();
    }
  };
  const Observer = (host.ownerDocument.defaultView as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver;
  const obs = new Observer((records) => {
    const targets = new Set<Element>();
    for (const r of records) {
      const el = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
      if (el !== null) targets.add(el);
    }
    for (const el of targets) clean(el);
  });
  obs.observe(host, { childList: true, subtree: true, attributes: true, characterData: true });
  return () => { obs.disconnect(); };
}
