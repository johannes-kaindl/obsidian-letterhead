// Der vendored Kit-Code samt dem reinen Teil der App muss frei von obsidian-Importen bleiben —
// das ist die Zusicherung, dass die Rechenlogik in Node/vitest testbar ist.
//
// Bewusst ein Script statt eines grep-Einzeilers in package.json: der Einzeiler
// hatte nur `from '…'` mit einfachen Anfuehrungszeichen erfasst und war damit
// blind fuer genau den Fremdcode, den er pruefen soll — das Kit schreibt doppelte.
// Gemessen im drift-audit 2026-08-05: ein Verstoss mit doppelten Quotes lief hier
// gruen durch. (Muster uebernommen von obsidian-paperize, das denselben Defekt so
// geloest hat; dort wiederum von 3d-codeblocks.)
//
// Wer das Script anfasst: gegen einen echten Verstoss in BEIDEN Quote-Stilen laufen
// lassen und den Exit-Code pruefen — ein Gate, das nie rot wird, ist kein Gate.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["src/vendor"];
// kit-obsidian vendors Kit code from obsidian-kit's src/obsidian/ tree (not
// src/pure/) — it is Obsidian-dependent by design, same as this repo's own
// src/obsidian/ (which sits outside ROOTS and is exempt for the same reason).
// Die App letterhead (vendort unter kit-app/) trägt ihre reine Hälfte in `core/` und `strings.ts`; `obsidian/`, `index.ts` und `css.ts` hängen an Obsidian.
const EXCLUDED = ["src/vendor/kit-obsidian", "src/vendor/kit-app/letterhead/obsidian", "src/vendor/kit-app/letterhead/index.ts"];
const FORBIDDEN = /(?:from|import)\s*\(?\s*["']obsidian(\/[^"']*)?["']/;

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (EXCLUDED.includes(full)) return [];
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const offenders = ROOTS.flatMap(walk)
  .filter((file) => file.endsWith(".ts"))
  .filter((file) => FORBIDDEN.test(readFileSync(file, "utf8")));

if (offenders.length > 0) {
  console.error("obsidian-Import in pure Code gefunden:");
  for (const file of offenders) console.error(`  ${file}`);
  process.exit(1);
}

console.log(`check:pure: ${ROOTS.join(" + ")} sind frei von obsidian-Importen`);
