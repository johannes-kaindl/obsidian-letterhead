// vendored from obsidian-kit@0.174.0, src/obsidian/render-remote-math.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// render-remote-math.ts — solange `withRenderedNote({ remote: "block" })` zeichnet, setzt MathJax nichts ein, was der Browser aus dem Netz abruft.
//
// Warum hier und nicht im Text der Formel: `\mmlToken{mglyph}[src=…]` wird zu einem `<img>`, und TeX kann jeden Befehl umbenennen, zusammensetzen und in der nächsten Notiz weiterverwenden (`\def` gilt, bis Obsidian schließt). Obsidian setzt dazu nicht nur
// `$…$` als Formel, sondern auch Beschriftungen in Diagrammen und jedes Element mit der Klasse `math`, samt den Attributen darin. Ein Leser des Textes übersah davon vier Wege (Urteil 92, leck-5 und leck-7 bis leck-9).
//
// MathJax prüft selbst jedes Attribut jeder Formel an einer Stelle, bevor es zeichnet (`safe.sanitizeNode` seiner Erweiterung `ui/safe`, gelesen an Obsidian 1.16.2; Obsidian setzt dort seine eigene Regel für Adressen ein). An derselben Stelle nimmt dieser Wächter
// heraus, was lädt. Er gilt, solange ein Export läuft und noch {@link MATH_GUARD_LINGER_MS} danach (Mermaid und Einbettungen zeichnen mitunter später), für die ganze App: Eine Formel mit einem Netzbild, die in diesem Augenblick anderswo gezeichnet wird, bleibt dort ohne Bild, bis die Notiz neu gezeichnet wird.
//
// Die Stelle ist nicht Teil von Obsidians öffentlicher Schnittstelle. Fehlt sie, gibt {@link guardMath} `null`, und der Aufrufer zeigt jede Formel mit einem Befehl als Quelltext.
import { loadMathJax } from "obsidian";
import { BLANK_IMAGE } from "../kit/parked-address";
import { cssLoadsRemote, isLocalRef } from "../kit/safe-markdown";
import { withTimeout } from "../kit/timeout";
import { realClock, type ClockPort } from "./clock";

/** So lange wartet {@link guardMath} auf MathJax. */
export const MATH_GUARD_TIMEOUT_MS = 5_000;
/** So lange nach dem Export lässt `withRenderedNote` den Wächter stehen. */
export const MATH_GUARD_LINGER_MS = 30_000;

interface MathNode { attributes?: { getAllAttributes?: () => Record<string, unknown> } }
interface SafeMath { sanitizeNode?: (node: MathNode) => void }

/** Nimmt einem Knoten der Formel, was laden würde. Die Namen vergleicht der Browser ohne Groß und Klein, MathJax nicht (`STYLE=…` geht an seiner eigenen Prüfung vorbei). */
function settleNode(node: MathNode, onRemoved: (ref: string) => void): void {
  const attributes = node.attributes?.getAllAttributes?.() ?? {};
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value !== "string") continue;
    const kind = name.toLowerCase();
    if (kind === "href" || !(kind === "src" ? !isLocalRef(value, false) : cssLoadsRemote(value, kind === "style"))) continue;
    // Ohne Quelle schriebe MathJax `src="undefined"`.
    if (kind === "src") attributes[name] = BLANK_IMAGE;
    else delete attributes[name];
    onRemoved(value);
  }
}

interface Guard { wrapped: (node: MathNode) => void; before: (node: MathNode) => void; owners: Set<{ onRemoved: (ref: string) => void }> }
/** Je MathJax eine Funktion für alle, die gerade exportieren: Mit dem Nachlauf legte sonst jeder Export eines Stapels eine weitere Schicht darüber, die nie mehr ginge. */
const installed = new WeakMap<SafeMath, Guard>();

function install(target: SafeMath, before: (node: MathNode) => void): Guard {
  const owners: Guard["owners"] = new Set();
  const guard: Guard = {
    before, owners,
    wrapped: (node) => {
      before.call(target, node);
      if (owners.size > 0) settleNode(node, (ref) => { for (const owner of owners) owner.onRemoved(ref); });
    },
  };
  target.sanitizeNode = guard.wrapped;
  installed.set(target, guard);
  return guard;
}

/** Stellt den Wächter auf; die Rückgabe nimmt ihn wieder weg. `null`: MathJax ist nicht da, kommt nicht rechtzeitig oder ist anders gebaut, es gibt keinen Wächter. */
export async function guardMath(onRemoved: (ref: string) => void, clock: ClockPort = realClock): Promise<(() => void) | null> {
  let safe: SafeMath | undefined;
  try {
    if ((await withTimeout(loadMathJax(), MATH_GUARD_TIMEOUT_MS, clock)).timedOut) return null;
    safe = (window as unknown as { MathJax?: { startup?: { document?: { safe?: SafeMath } } } }).MathJax?.startup?.document?.safe;
  } catch {
    return null;
  }
  const before = safe?.sanitizeNode;
  if (safe === undefined || typeof before !== "function") return null;
  const target = safe;
  const existing = installed.get(target);
  // Liegt inzwischen eine fremde Prüfung obenauf, ist nicht zu sehen, ob sie die alte noch aufruft: dann kommt ein neuer Wächter darüber.
  const guard = existing !== undefined && before === existing.wrapped ? existing : install(target, before);
  const owner = { onRemoved };
  guard.owners.add(owner);
  return () => {
    guard.owners.delete(owner);
    // Hat inzwischen ein anderes Plugin mit demselben Baustein seinen Wächter darübergelegt, bleibt dieser ohne Wirkung darunter liegen, statt den anderen mitzunehmen.
    if (guard.owners.size > 0 || target.sanitizeNode !== guard.wrapped) return;
    target.sanitizeNode = guard.before;
    installed.delete(target);
  };
}
