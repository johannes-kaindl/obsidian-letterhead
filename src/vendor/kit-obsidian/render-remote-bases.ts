// vendored from obsidian-kit@0.174.0, src/obsidian/render-remote-bases.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// render-remote-bases.ts — Titelbilder einer Bases-Ansicht für `withRenderedNote({ remote: "block" })`.
//
// Karten und Kanban holen das Titelbild aus einer Eigenschaft der gezeigten Notizen (`image: note.cover`), im Text der gezeichneten Notiz steht die Adresse also nirgends. Bases lädt sie über `new Image()`, ohne das Bild je in den Baum zu hängen, und als
// Hintergrund in derselben Aufgabe, in der es die Karte einhängt (gelesen an Obsidian 1.16.2, nachgestellt in Chromium und WebKit, Urteil 92, leck-1): Kein Beobachter kommt dazwischen. Deshalb verliert die Ansicht hier die Angabe `image`, bevor Bases sie
// liest, aber nur, wenn ein Titelbild aus dem Netz kommen kann: Führt keine Notiz im Vault unter dieser Eigenschaft eine Netz-Adresse, bleibt die Ansicht, wie sie ist.
import { parseYaml, stringifyYaml, type App } from "obsidian";

/** Kann das Titelbild aus dieser Eigenschaft eine Netz-Adresse sein? Bei einer Formel oder einem Wert der Datei ist es nicht zu sehen, also ja. */
function coverMayLoad(app: App, property: string): boolean {
  const name = /^(?:note\.)?([^.]+)$/.exec(property.trim())?.[1]?.toLowerCase();
  if (name === undefined) return true;
  return app.vault.getMarkdownFiles().some((file) => {
    const frontmatter: Record<string, unknown> = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
    return Object.entries(frontmatter).some(([key, value]) => key.toLowerCase() === name && /https?:|\/\//i.test(JSON.stringify(value) ?? ""));
  });
}

/** Der Text der Base ohne Titelbilder, die aus dem Netz kommen können, und wie viele Ansichten eines verlieren; `null`, wenn sich nichts ändert (auch bei YAML, das sich nicht lesen lässt: Bases zeigt dann selbst nur den Fehler). */
export function withoutRemoteCovers(app: App, base: string): { text: string; views: number } | null {
  let read: unknown;
  try {
    read = parseYaml(base);
  } catch {
    return null;
  }
  const views = (read as { views?: unknown } | null)?.views;
  if (!Array.isArray(views)) return null;
  let taken = 0;
  for (const view of views as unknown[]) {
    if (typeof view !== "object" || view === null) continue;
    const { image } = view as { image?: unknown };
    if (typeof image !== "string" || !coverMayLoad(app, image)) continue;
    delete (view as { image?: unknown }).image;
    taken++;
  }
  return taken === 0 ? null : { text: stringifyYaml(read), views: taken };
}
