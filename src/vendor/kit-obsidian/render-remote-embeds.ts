// vendored from obsidian-kit@0.174.0, src/obsidian/render-remote-embeds.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// render-remote-embeds.ts — eingebettete Notizen für `withRenderedNote({ remote: "block" })`.
//
// Obsidian liest den Text einer eingebetteten Notiz selbst; die Netzsperre im Text (`render-remote-block`, Schritt 1) erreicht ihn nicht, und in WebKit kommt der Beobachter am DOM zu spät (gemessen 2026-12-25 am iPhone: 5 von 5 Netzbildern aus
// eingebetteten Notizen abgerufen). Deshalb zeichnet dieses Modul eine Einbettung selbst, WENN in ihr (auch über weitere Einbettungen) etwas laden könnte: derselbe Weg wie die Hauptnotiz, nur mit dem Text der eingebetteten. Alles andere
// zeichnet weiter Obsidian. In einer Einbettung, die das Kit zeichnet, gilt das nur noch für Notizen ohne eigene Einbettungen: Obsidian zählt die Tiefe dort wieder ab null und zeichnete Stufen, die niemand angesehen hat (Urteil 92, treue-1).
//
// Eine eingebettete Base-Datei zeichnet das Kit als Base-Block, wenn sonst Titelbilder aus dem Netz kämen (`render-remote-bases`).
//
// Welche Einbettungen es gibt, sagt der gebaute Baum (`.internal-embed`), und wohin sie zeigen, dieselbe Auflösung, die Obsidian gleich danach fragt. Die Suche vorab ({@link findLoadingEmbeds}) liest nur Text: Übersieht sie eine Einbettung,
// zeichnet das Kit sie trotzdem selbst.
//
// Der Aufbau ist der von Obsidian (1.16.2): `span.internal-embed.markdown-embed.inline-embed` mit dem Namen der Notiz und dem Inhalt in `.markdown-embed-content > .markdown-preview-view`. Der Zuschnitt auf Abschnitt oder Block kommt aus
// `resolveSubpath`; ein unbekannter Abschnitt zeigt wie dort die ganze Notiz. Tiefer als {@link MAX_DEPTH} steht ein Link. Einen Suchblock in einer Einbettung baut nur Obsidians eigener Weg: Hier steht er als Quelltext da, und `withRenderedNote` meldet es.
import { parseLinktext, parseYaml, resolveSubpath, stringifyYaml, type App, type CachedMetadata, type ListItemCache, type TFile } from "obsidian";
import { withoutRemoteCovers } from "./render-remote-bases";

/** So viele Stufen von Einbettungen zeichnet Obsidian ineinander (gelesen an 1.16.2). */
export const MAX_DEPTH = 5;

/** Eine eingebettete Notiz oder Base. `text` ist, was Obsidian zeigen würde (Abschnitt, Block oder alles; bei einer Base ihr Text als Codeblock), `null`, wenn sie sich nicht lesen lässt. */
export interface EmbeddedNote {
  path: string;
  subpath: string;
  /** Überschrift der Einbettung, leer bei einem Abschnitt. */
  title: string;
  text: string | null;
  /** Nur bei einer Base: Kommen Titelbilder womöglich aus dem Netz? */
  base?: { loads: boolean };
}

export interface EmbedReader {
  /** Zeigt der Link auf eine Notiz oder eine Base (nicht auf ein Bild, ein Canvas oder ins Leere)? */
  draws: (link: string, sourcePath: string) => boolean;
  /** `null`, wenn er auf keine davon zeigt. */
  read: (link: string, sourcePath: string) => Promise<EmbeddedNote | null>;
}

/** Der Listenpunkt samt seinen Unterpunkten, um seine Einrückung nach links gerückt. */
function listItemText(text: string, item: ListItemCache, all: readonly ListItemCache[]): string {
  const lines = new Set([item.position.start.line]);
  let last = item;
  for (const next of all.slice(all.indexOf(item) + 1)) {
    if (!lines.has(next.parent)) break;
    lines.add(next.position.start.line);
    last = next;
  }
  const rows = text.slice(item.position.start.offset - item.position.start.col, last.position.end.offset).split("\n");
  const width = (/^\s*/.exec(rows[0] ?? "")?.[0] ?? "").replace(/\t/g, "    ").length;
  return rows.map((row) => {
    let at = 0;
    for (let seen = 0; at < row.length && seen < width; at++) seen += row[at] === "\t" ? 4 : 1;
    return row.slice(at);
  }).join("\n");
}

/** Was eine Einbettung mit `subpath` aus `text` zeigt. */
export function embeddedText(text: string, cache: CachedMetadata | null, subpath: string): string {
  const part = cache === null || subpath === "" ? null : resolveSubpath(cache, subpath);
  if (part === null) return text;
  if (part.type === "block" && part.list) return listItemText(text, part.list, cache?.listItems ?? []);
  const cut = text.slice(part.start.offset, part.end?.offset ?? text.length);
  return part.type === "footnote" ? cut.replace(/^\[\^[^\]]+\]:\s*/, "").replace(/\n(?: {4}|\t)/g, "\n") : cut;
}

/** `text` als Codeblock, mit einem Zaun, den er nicht schließt. */
function fenced(language: string, text: string): string {
  const fence = "`".repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), (m) => m[0].length + 1)));
  return `${fence}${language}\n${text}\n${fence}`;
}

/** Eine Base als Codeblock. Er zeigt die erste Ansicht, eine Einbettung die in `subpath` genannte: Die rückt nach vorn. */
function baseBlock(text: string, subpath: string): string {
  const name = subpath.replace(/^#/, "");
  if (name === "") return fenced("base", text);
  try {
    const read = parseYaml(text) as { views?: unknown } | null;
    const views = read?.views;
    if (!Array.isArray(views)) return fenced("base", text);
    const named = (view: unknown): boolean => (view as { name?: unknown } | null)?.name === name;
    return fenced("base", stringifyYaml({ ...read, views: [...(views as unknown[]).filter(named), ...(views as unknown[]).filter((view) => !named(view))] }).trimEnd());
  } catch {
    return fenced("base", text); // Bases zeigt den Lesefehler selbst.
  }
}

/** Der Leser am Vault. Aufgelöst wird wie in Obsidians eigener Einbettung (`parseLinktext`, `getFirstLinkpathDest`). */
export function embedReader(app: App): EmbedReader {
  const find = (link: string, sourcePath: string): { file: TFile; subpath: string; base: boolean } | null => {
    const { path, subpath } = parseLinktext(link);
    const file = app.metadataCache.getFirstLinkpathDest(path, sourcePath);
    const kind = file?.extension.toLowerCase();
    return file !== null && (kind === "md" || kind === "base") ? { file, subpath, base: kind === "base" } : null;
  };
  return {
    draws: (link, sourcePath) => find(link, sourcePath) !== null,
    read: async (link, sourcePath) => {
      const hit = find(link, sourcePath);
      if (hit === null) return null;
      const { file, subpath, base } = hit;
      const note = { path: file.path, subpath, title: subpath === "" ? file.basename : "" };
      try {
        const text = await app.vault.cachedRead(file);
        return base ? { ...note, text: baseBlock(text, subpath), base: { loads: withoutRemoteCovers(app, text) !== null } } : { ...note, text: embeddedText(text, app.metadataCache.getFileCache(file), subpath) };
      } catch {
        return { ...note, text: null }; // Nicht lesbar: der Aufrufer zeigt einen Link.
      }
    },
  };
}

/** Die Einbettungen eines Textes, so wie Obsidian sie als `src` schreibt. Auch in Code gelesen; was fehlt oder zu viel ist, kostet nur einen Lesevorgang. */
export function embedsIn(markdown: string): string[] {
  const out = Array.from(markdown.matchAll(/!\[\[([^\]\n|]+)/g), (m) => (m[1] ?? "").trim());
  for (const m of markdown.matchAll(/!\[[^\]\n]*\]\([ \t]*(?:<([^>\n]+)>|([^)\s]+))/g)) {
    const link = m[1] ?? m[2] ?? "";
    try {
      out.push(decodeURIComponent(link));
    } catch {
      out.push(link);
    }
  }
  return out;
}

/** Was die Suche über eine Einbettung weiß, je Link und Quellnotiz; `null`, wenn sie sie nicht kennt. */
export type LoadingEmbeds = (link: string, sourcePath: string) => {
  note: EmbeddedNote;
  /** In ihr und in allem darunter lädt nichts. */
  calm: boolean;
  /** Sie bettet selbst nichts ein. */
  leaf: boolean;
} | null;

/** Folgt den Einbettungen ab `markdown` so tief, wie sie gezeichnet werden, und findet die, in denen selbst oder tiefer etwas lädt. */
export async function findLoadingEmbeds(markdown: string, sourcePath: string, read: EmbedReader["read"], loads: (text: string) => boolean): Promise<LoadingEmbeds> {
  // Ein Knoten je Notiz und Ausschnitt; der Anzeigename gehört zum Link, zwei Links auf dieselbe Notiz dürfen verschieden heißen.
  interface Node { loading: boolean; leaf: boolean; parents: Set<Node> }
  const nodes = new Map<string, Node>();
  const links = new Map<string, { note: EmbeddedNote; node: Node }>();
  const linkKey = (link: string, from: string): string => `${from}\n${link}`;
  // Der Reihe nach, Stufe für Stufe: jede Notiz steht so mit ihrer kleinsten Tiefe an.
  const queue: { embeds: string[]; path: string; node: Node | null; depth: number }[] = [{ embeds: embedsIn(markdown), path: sourcePath, node: null, depth: 0 }];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    for (const link of next.embeds) {
      let hit = links.get(linkKey(link, next.path));
      if (hit === undefined) {
        const note = await read(link, next.path);
        if (note === null) continue;
        const key = `${note.path}\n${note.subpath}`;
        let node = nodes.get(key);
        if (node === undefined) {
          const embeds = note.text === null || note.base !== undefined ? [] : embedsIn(note.text);
          node = { loading: note.text === null || (note.base?.loads ?? loads(note.text)), leaf: embeds.length === 0, parents: new Set() };
          nodes.set(key, node);
          if (next.depth + 1 < MAX_DEPTH) queue.push({ embeds, path: note.path, node, depth: next.depth + 1 });
        }
        hit = { note, node };
        links.set(linkKey(link, next.path), hit);
      }
      if (next.node !== null) hit.node.parents.add(next.node);
    }
  }
  const spread = Array.from(nodes.values()).filter((n) => n.loading);
  for (let node = spread.pop(); node !== undefined; node = spread.pop()) {
    for (const parent of node.parents) {
      if (parent.loading) continue;
      parent.loading = true;
      spread.push(parent);
    }
  }
  return (link, from) => {
    const hit = links.get(linkKey(link, from));
    return hit === undefined ? null : { note: hit.note, calm: !hit.node.loading, leaf: hit.node.leaf };
  };
}

/** Mit `is-loaded` lässt Obsidian die Einbettung liegen. Die Klasse steht zuletzt, wie bei ihm: Das gespeicherte Dokument soll gleich aussehen, ob er oder das Kit zeichnet. */
const load = (box: HTMLElement, ...kinds: string[]): void => {
  box.classList.remove("is-loaded");
  box.classList.add(...kinds, "is-loaded");
};

export interface BlockedDrawOptions {
  markdown: string;
  sourcePath: string;
  host: HTMLElement;
  embeds: LoadingEmbeds;
  reader: EmbedReader;
  /** Zeichnet mit toten Adressen, wo etwas laden könnte; `built` läuft, sobald der Baum steht und bevor ihn sonst jemand liest. */
  render: (markdown: string, el: HTMLElement, sourcePath: string, built: () => void) => Promise<void>;
  /** Räumt den gerade gebauten Baum auf (`settleBuilt`). */
  settle: (el: HTMLElement) => void;
  /** `false`, sobald niemand mehr wartet (Frist, Abbruch): dann beginnt keine weitere Einbettung. */
  alive: () => boolean;
}

/** Zeichnet `markdown` in den Host und darin jede Einbettung, in der etwas laden könnte, mit demselben Schutz. Scheitert eine (ein fremdes Plugin wirft), stehen die übrigen trotzdem da, und der erste Fehler kommt am Ende. */
export async function drawBlocked(opts: BlockedDrawOptions): Promise<void> {
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (e) {
      failures.push(e);
    }
  };
  const draw = async (text: string, el: HTMLElement, path: string, depth: number): Promise<void> => {
    const own: { box: HTMLElement; link: string; note: EmbeddedNote | null }[] = [];
    let settled = false;
    const built = (): void => {
      if (settled) return;
      settled = true;
      opts.settle(el);
      for (const box of Array.from(el.querySelectorAll<HTMLElement>(".internal-embed:not(.is-loaded)"))) {
        const link = box.getAttribute("src") ?? "";
        if (!opts.reader.draws(link, path)) continue;
        const known = opts.embeds(link, path);
        if (known?.calm === true && (depth === 0 || (known.leaf && depth < MAX_DEPTH))) continue;
        load(box);
        box.replaceChildren();
        own.push({ box, link, note: known?.note ?? null });
      }
    };
    await attempt(() => opts.render(text, el, path, built));
    built();
    // Alle zugleich, wie Obsidian: Nacheinander kostete jede Einbettung mit einer Formel 100 ms, und eine lange Sammelnotiz lief in die Frist (Urteil 92, treue-3). Ihre Kästen stehen schon an ihrem Platz.
    await Promise.all(own.map(({ box, link, note: known }) => attempt(async () => {
      const note = known ?? await opts.reader.read(link, path);
      if (!opts.alive()) return;
      if (note === null || note.text === null || depth >= MAX_DEPTH) {
        box.replaceWith(createEl("a", { cls: "internal-link", text: box.getAttribute("alt") || link, href: link, attr: { "data-href": link } }));
        return;
      }
      if (note.base !== undefined) {
        load(box, "bases-embed");
        await draw(note.text, box, path, depth + 1);
        return;
      }
      load(box, "markdown-embed", "inline-embed");
      box.createDiv({ cls: "embed-title markdown-embed-title", text: note.title });
      const content = box.createDiv({ cls: "markdown-embed-content" }).createDiv({ cls: "markdown-preview-view markdown-rendered" });
      await draw(note.text, content, note.path, depth + 1);
    })));
  };
  await draw(opts.markdown, opts.host, opts.sourcePath, 0);
  if (failures.length > 0) throw failures[0];
}
