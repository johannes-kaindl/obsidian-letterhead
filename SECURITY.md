# Security Policy

> 🇬🇧 English · [🇩🇪 Deutsch](SECURITY.de.md)

## Supported versions
The most recently published version receives security updates.

## Reporting a vulnerability
Please do **not** report security issues publicly as an issue. Email **code@jkaindl.de** (PGP welcome). You will get a prompt acknowledgement and be kept informed about the fix.

## Auditability & supply chain
Letterhead is built so you can verify what it does by reading it:

- **Readable source, reproducibly built.** The plugin is TypeScript in `src/`, bundled to `main.js` via `esbuild`. `main.js` is a build artifact — it is gitignored and not committed — so there is no byte-identical "source = output" file to point at; instead a release is built fresh from the tagged source by GitHub Actions and cryptographically attested (see *Release channels* below for what each distribution channel does and does not prove). The source itself stays fully readable, unminified, and dependency-light.
- **No telemetry, no servers of its own.** No tracking and no remote endpoints of the plugin. The only network requests are for web content that your letter's body itself contains, such as an `http` or `https` image or an embedded web page or video: it is loaded when the letter is rendered, that is for preview, print or export (images on a desktop export through Obsidian's `requestUrl`, with a 15 second limit per image; in the vector PDF through the image decoder). A letter without web content makes no request. Everything else happens locally in your vault.
- **No dynamic code execution.** No `eval`, no `new Function`, no dynamic `import()`. The only third-party runtime dependency is Obsidian's own API.
- **Logo only from your vault.** The Base64 encoder (`bytesToBase64` in the vendored `src/vendor/kit/data-url.ts`) embeds your configured logo (a local vault file) into the letter as a `data:` URL — the logo is never fetched from the web.
- **Vault access only.** Reads the note and the files its letter uses (logo, images, theme files) through the Obsidian API. It writes the exported PDF to the target you choose (next to the note, the attachment folder, a folder of your own, or — for sharing — the hidden folder `.letterhead-export`), creating missing folders; the letter fields into a note's frontmatter when you have them inserted; `custom-css-backup.css` in the plugin folder when you reset the custom CSS; and its own settings. If the settings file is damaged and you choose **Start over with default settings**, the plugin keeps the damaged file in the plugin folder under another name (`data-unreadable-….json`); it can contain your sender profile, so delete it when you no longer need it. It reads and writes no files outside your vault.
- **Own PDF engine, no runtime dependency.** The mobile vector-PDF export is produced by a dependency-free PDF writer (the vendored `obsidian-kit` PDF engine under `src/vendor/kit/pdf/`) — no third-party PDF library. The finished file is handed to the OS via the system share sheet.

### A note on the community scorecard
Earlier versions of Letterhead were zero-build Vanilla JS, and the directory scorecard's *"build verification not available"* note reflected that there was no build to verify — the released file *was* the source. Since the plugin adopted a TypeScript + esbuild build (to share the PDF engine with other plugins via a vendored kit — see [`AGENTS.md`](AGENTS.md) → *Abweichungen von der Leitkonvention*), that note no longer applies in the same way: `main.js` is now genuinely built. Provenance now comes from the reproducible-build attestation described below, not from source/output byte-identity.

A GitHub release carries a **GitHub artifact attestation** (Sigstore/SLSA build provenance): the release workflow checks out the tagged commit, runs `npm ci` + `npm run gate` (which includes the build), and signs the resulting `main.js`, `manifest.json` and `styles.css` — the exact bytes it just built, tied by OIDC to the GitHub Actions workflow run and the tagged commit. Where that channel is available you get both: open, readable TypeScript source you can audit, and cryptographic proof that the shipped build came from that source.

### Release channels
Letterhead is distributed through two channels. They do **not** carry the same guarantees, and it is worth knowing which one your copy came from:

| Channel | Ships | Proves |
|---|---|---|
| **GitHub release** — built by Actions | `main.js`, `manifest.json`, `styles.css`, plus a Sigstore/SLSA attestation | that these exact bytes were built by this repository's workflow from the tagged commit |
| **Forgejo release** — `git.jkaindl.de` | the same three files, plus `checksums.sha256` | that the files you downloaded are the ones that were published — integrity, not build provenance |

**Releases without an attestation:** 1.6.5 and 1.6.6 were not built by the GitHub Actions workflow, so they carry no attestation (checked for 1.6.6 on 2026-09-26: `gh attestation verify` finds none). Nothing about the build differs: both were produced by the same `npm run gate` from the tagged source, and `checksums.sha256` covers the published files. What is missing is the independent, cryptographic link between those files and the commit — a checksum you fetch from the same server as the files cannot establish that link on its own.

If you need build provenance for one of those two versions, build from source instead: check out the tag, run `npm ci && npm run build`, and compare the resulting `main.js` against the one you were served. Releases published through the release workflow carry the attestation described below.

### Verifying a release
When a release is published through GitHub Actions, the workflow builds `main.js` from the tagged source and signs it with a Sigstore/SLSA build-provenance attestation. You can confirm that the `main.js` you run was built by this repository's release workflow from the tagged source:

```sh
gh attestation verify main.js --repo johannes-kaindl/obsidian-letterhead
```

⚠️ **For 1.6.5 and 1.6.6 this command cannot succeed**, because those releases have no attestation. Treat a failure there as the expected outcome, not as evidence of tampering; use the build-from-source check described above instead.

This does not mean the shipped `main.js` is byte-identical to any file in the repository (there is none — it is build output); it means the attested bytes were produced by a verifiable build of the tagged commit, not substituted afterwards.
