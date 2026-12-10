// vendored from obsidian-kit@0.145.0, src/apps/letterhead/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Letterhead at the Obsidian CLI (contract: code-kit `cli-contract`, registration: obsidian-kit `cli-actions`). Each action translates only: the export
 *  and the frontmatter insert are the functions the palette commands run (`LetterheadApp.exportNote`, `addLetterFields`), a dry run plans with the
 *  same file name, output target and field list. The answers are English and do not go through the plugin's i18n. Every action takes one note: the
 *  active note, which the commands of the app work on, is no target here. */
import type { Plugin, TFile } from "obsidian";
import { cliTargetNote, registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { CliActionError, cliStateText, type CliOutcome } from "../../../kit/cli-contract";
import { errorMessage } from "../../../kit/error-message";
import { normInfozeile, normSprache, normStil } from "../core/frontmatter";
import type { ExportWay, LetterExport, LetterFields, LetterheadApp, PdfEngine } from "./app";
import { PRESET_STYLESHEET } from "./html-engine";
import { LETTER_THEME_KEY } from "./theme";
import { normalizePrintProfile } from "../../../kit-obsidian/theme-settings";
import { EXPORT_THEME_STRINGS_EN, exportThemeProblemText } from "../../../kit-obsidian/theme-export";
import type { OutputMode } from "./output";

const DESTINATIONS: Record<OutputMode, string> = {
  nextToNote: "beside-note",
  attachmentFolder: "attachment-folder",
  customFolder: "custom-folder",
  share: "share",
};

const destinationName = (mode: OutputMode): string => DESTINATIONS[mode] ?? cliStateText(String(mode));

/** Where the PDF goes, in words; for the custom folder its path. */
function outputPlace(app: LetterheadApp): string {
  const mode = app.outputMode();
  if (mode === "nextToNote") return "beside the note";
  if (mode === "attachmentFolder") return "the attachment folder of the vault";
  if (mode === "share") return "the share sheet of the system";
  const folder = app.outputTarget().folder.replace(/^\/+|\/+$/g, "");
  return folder === "" ? "the vault root" : cliStateText(folder);
}

/** What `letterhead:status` shows: settings and switches. Nothing of the sender profile, only whether there is one. */
export function letterheadCliState(app: LetterheadApp): Record<string, unknown> {
  const s = app.settings;
  return {
    output_destination: destinationName(app.outputMode()),
    output_place: outputPlace(app),
    layout: cliStateText(String(s.dinForm)),
    style: normStil(s.stil) || "sachlich",
    info_block: normInfozeile(s.infozeile) || "vollstaendig",
    letter_language: normSprache(s.briefSprache) || "de",
    sender_profile: Object.values(s.sender ?? {}).some((v) => String(v ?? "").trim() !== ""),
    logo: s.showLogo && (s.logoPath || "").trim() !== "",
    custom_css: (s.customCss || "").trim() !== "" && s.customCss !== PRESET_STYLESHEET,
    theme: cliStateText(s.letterTheme || LETTER_THEME_KEY),
    themes_folder: cliStateText(s.themesFolder || ""),
    print_profile: normalizePrintProfile(s.printProfile),
    browser_pdf: app.browserPdfAvailable(),
  };
}

const shareRefusal = (): CliActionError => new CliActionError(
  "refused",
  'the output destination is "Share / open in another app", which opens a dialog of the system',
  'Change "Output destination" in the settings of the plugin to a place in the vault.',
);

/** Everything both halves of an export check before anything else: the output target, the note, whether its properties are known. */
function exportable(app: LetterheadApp, call: CliCall): { file: TFile; fields: LetterFields } {
  if (app.outputMode() === "share") throw shareRefusal();
  const file = cliTargetNote(call);
  // Without the metadata of the note the letter would come out with empty fields and still count as done.
  if (app.app.metadataCache.getFileCache(file) === null) {
    throw new CliActionError("refused", `Obsidian has not read the properties of ${file.path} yet`, "Try again in a moment.");
  }
  return { file, fields: app.letterFields(file) };
}

const NO_RECIPIENT = "No recipient in the frontmatter: the address window of the letter is empty.";

const plannedEngine = (app: LetterheadApp, way: ExportWay): PdfEngine => (way === "auto" && app.browserPdfAvailable() ? "browser" : "vector");

async function previewExport(app: LetterheadApp, way: ExportWay, call: CliCall): Promise<CliOutcome> {
  const { file, fields } = exportable(app, call);
  const path = await app.plannedPdfPath(fields);
  if (path === null) {
    throw new CliActionError(
      "refused",
      "the path in the attachment folder cannot be told without Obsidian creating it: the attachment setting cannot be read, or the folder is missing and Obsidian would rewrite the file name",
      "Run without dry-run, create the attachment folder first, or choose another output target.",
    );
  }
  const engine = plannedEngine(app, way);
  const recipientMissing = fields.recipient.length === 0;
  return {
    summary: `Would export ${file.path} to ${path} with the ${engine} engine.`,
    details: [
      ...(engine === "browser" ? ["If the browser PDF fails (a hidden window, a time limit), the vector PDF takes over."] : []),
      ...(recipientMissing ? [NO_RECIPIENT] : []),
    ],
    effect: "created",
    paths: [path],
    data: { note: file.path, destination: destinationName(app.outputMode()), engine, recipient_missing: recipientMissing },
  };
}

async function runExport(app: LetterheadApp, way: ExportWay, call: CliCall): Promise<CliOutcome> {
  const { file } = exportable(app, call);
  let done: LetterExport;
  try {
    done = await app.exportNote(file, way);
  } catch (e) {
    console.error("Letterhead: export from the command line failed", e);
    throw new CliActionError("failed", `the letter of ${file.path} could not be exported: ${errorMessage(e)}`, "The developer console of the app has the details.");
  }
  if (!done.saved.ok) throw new CliActionError("failed", `the PDF of ${file.path} could not be saved: ${done.saved.message}`);
  const path = done.saved.path;
  // "share" is refused above; only a target changed while the letter was drawn leads here.
  if (path === null) throw new CliActionError("failed", "the output target changed to sharing during the export: the PDF went to the share sheet, not to a place in the vault");
  const themeProblems = done.themeProblems.map((p) => cliStateText(exportThemeProblemText(EXPORT_THEME_STRINGS_EN, p)));
  const theme = done.themeName === null ? null : cliStateText(done.themeName);
  return {
    summary: `Exported ${file.path} to ${path} with the ${done.engine} engine${done.browserFailure === null ? "" : " (the browser PDF failed)"}.`,
    details: [
      ...(done.browserFailure === null ? [] : [`The browser PDF failed, this is the vector PDF: ${done.browserFailure}`]),
      ...(done.recipientMissing ? [NO_RECIPIENT] : []),
      ...(done.logoMissing ? ["The logo could not be read: the letter has none."] : []),
      ...(done.simplified > 0 ? [`Blocks of the text the vector engine simplified: ${done.simplified}.`] : []),
      ...(theme === null ? [] : [`theme: ${theme}`]),
      ...themeProblems.map((p) => `theme: ${p}`),
    ],
    effect: "created",
    paths: [path],
    data: {
      note: file.path, destination: destinationName(app.outputMode()), engine: done.engine,
      ...(done.browserFailure === null ? {} : { browser_failure: done.browserFailure }),
      recipient_missing: done.recipientMissing, logo_missing: done.logoMissing, simplified: done.simplified,
      theme, theme_problems: themeProblems,
    },
  };
}

async function plannedFields(app: LetterheadApp, file: TFile): Promise<string[]> {
  try {
    return await app.plannedLetterFields(file);
  } catch (e) {
    throw new CliActionError("refused", `the frontmatter of ${file.path} cannot be read (${errorMessage(e).replace(/\s+/g, " ")}); nothing was written`, "Repair the block in the note first.");
  }
}

function insertOutcome(path: string, added: string[], preview: boolean): CliOutcome {
  if (added.length === 0) return { summary: `${path} already has every letter field.`, effect: "unchanged", data: { note: path, added } };
  return {
    summary: `${preview ? "Would add" : "Added"} ${added.length} letter field${added.length === 1 ? "" : "s"} to the frontmatter of ${path}.`,
    details: [added.join(", ")],
    effect: "changed",
    paths: [path],
    data: { note: path, added },
  };
}

async function previewInsert(app: LetterheadApp, call: CliCall): Promise<CliOutcome> {
  const file = cliTargetNote(call);
  return insertOutcome(file.path, await plannedFields(app, file), true);
}

async function runInsert(app: LetterheadApp, call: CliCall): Promise<CliOutcome> {
  const file = cliTargetNote(call);
  // Nothing to add: the file is not handed to Obsidian at all, so its block stays byte for byte.
  if ((await plannedFields(app, file)).length === 0) return insertOutcome(file.path, [], false);
  return insertOutcome(file.path, await app.addLetterFields(file), false);
}

const WRITES_PDF = {
  description: "one new PDF at the output target of the settings (next to the note, in the attachment folder of the vault or in the custom folder); folders missing on the way are created",
  state: "output_place",
};

const NEVER_REPLACES = "Never replaces a file: a taken name gets the next number. Refused while the output destination is \"Share / open in another app\". An https image in the text is fetched from the net.";

function exportAction(app: LetterheadApp, name: string, way: ExportWay, description: string): CliAction {
  return {
    name,
    description: `${description} ${NEVER_REPLACES}`,
    writes: true,
    dryRun: true,
    scope: ["path", "file"],
    writesTo: WRITES_PDF,
    preview: (call) => previewExport(app, way, call),
    run: (call) => runExport(app, way, call),
  };
}

export function letterheadCliActions(app: LetterheadApp): CliAction[] {
  return [
    exportAction(app, "export", "auto",
      "Export one note (path= or file=) as a letter PDF, like the command \"Export letter as PDF\": on the desktop the browser engine of the app prints the letter (custom CSS applies), if it fails the vector engine takes over, and the answer names the engine."),
    exportAction(app, "export-vector", "vector",
      "Export one note (path= or file=) as a letter PDF with the vector engine and its fixed DIN layout, like the command \"Export letter as PDF (vector, fixed DIN layout)\"."),
    {
      name: "insert-frontmatter",
      description: "Add the letter fields one note (path= or file=) does not have yet to its frontmatter, with the keys of the letter language of the settings; fields that are there keep their value. Obsidian writes the whole frontmatter block anew: the values stay, a YAML comment in the block is lost.",
      writes: true,
      dryRun: true,
      scope: ["path", "file"],
      preview: (call) => previewInsert(app, call),
      run: (call) => runInsert(app, call),
    },
  ];
}

export function registerLetterheadCli(plugin: Plugin, app: LetterheadApp): CliRegistration {
  return registerCliActions(plugin, letterheadCliActions(app), { state: () => letterheadCliState(app) });
}
