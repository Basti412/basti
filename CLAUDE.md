# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

The only project is `adhs-app/`: **„Kopf sortiert. Dein ADHS-Lotse“**, a dependency-free static web app (vanilla HTML/CSS/JS, German UI) that prepares adults in Germany for a specialist ADHD diagnosis: questionnaires, checklists, documents, a per-questionnaire evaluation, a non-binding overall tendency and a report for the doctor. All user data stays in the browser. `adhs-app/README.md` documents content, scoring thresholds and the backup format — keep it in sync when those change.

`.github/workflows/gatsby.yml` is an unrelated GitHub-Pages/Gatsby template; there is no Gatsby project, so it fails if triggered on `main`. Don't assume it builds the app.

## Commands

There is no build, package manager, linter or test suite.

- Run: open `adhs-app/index.html` directly, or `cd adhs-app && python3 -m http.server` (Web Crypto for the encrypted backup needs a secure context: https, localhost, or `file://` in current Chromium).
- Syntax check: `node --check adhs-app/app.js && node --check adhs-app/data.js`
- Browser checks: ad-hoc Playwright scripts (Chromium is preinstalled; `require('playwright')` works). Use `devices['iPhone 13']` + `tap()` for mobile. When seeding state, inject `localStorage` via `context.addInitScript` **before** the page loads — the app debounces saves by 250 ms and rewrites the full state on `pagehide`, so setting storage and then reloading gets overwritten.

## Architecture

Script order in `index.html`: `data.js` (content, plain top-level globals) then `app.js` (one IIFE).

**`data.js` is the content model.** `MODULES` drives navigation, rendering, progress and gating. Each module has `id` (also the URL hash), `group`, `type`, and `required` (needed for the overall result) or `recommended`. Types:
- `form` (sections of fields: `text|number|textarea|select|checks|range|yn`; `req: true` counts toward completion; optional `rl` = neutral label used in the doctor report)
- `scale` (items + a key into `SCALES`)
- `dsm` / `fremd` (the 18 `DSM_ITEMS`, self vs. third-party; `fremd` texts come from `DSM_SHORT`)
- `checklist`, plus special views `dashboard`, `ablauf`, `report`.

Adding a questionnaire = add items + a `MODULES` entry; rendering, progress and focus mode follow automatically. Scoring must be added in `app.js`.

**Guideline versions.** `state.ui.leitlinie` is `'gueltig'` (current S3 guideline, default) or `'entwurf2026'` (consultation draft of 22.05.2026, not final). Modules, form fields and checklist items marked `only: 'entwurf2026'` exist only in the draft view. Always iterate active content via `mods()` / `onlyOk` (never raw `MODULES` except for the `MOD` lookup), and branch draft-specific logic on `isDraft()`. Draft-only texts live in `ABLAUF_2026`, `NEU_2026` and `SOURCES_2026` in `data.js`; they summarize secondary sources, so keep the „Entwurf – nicht final“ labelling.

**`app.js` flow:**
- State: one object in `localStorage` under `STORE_KEY = 'adhs-diagnosemappe-v1'`. **Do not rename the key** (it predates the product rename; changing it orphans existing user data). Answers live in `state.answers[moduleId][fieldId]`; example notes use `<itemId>_ex`. `state.ui` holds view settings, `state.pos` the focus-mode position.
- `render()` routes on `location.hash` and picks the view by module type. Scale/dsm/fremd/form modules render either in **focus mode** (one step per screen via `stepsOf()`/`goStep()`) or list mode, per `state.ui.mode`.
- Input handling is event delegation: form controls carry `data-mod`/`data-key`; buttons/links carry `data-act` dispatched in `onClick()`. After an answer, `refreshProgress()` updates badges, progress, focus dots and the result slot **in place** — avoid full `render()` on input (loses focus/scroll).
- Completion: `progress()`/`complete()` count items plus `req` fields (`itemsOf`/`fieldsOf`).
- Scoring: `compute()` builds all raw scores and differential-diagnosis `flags`. `recommend()` produces the overall tendency (only shown when every `required` module is complete). `evalModule()` produces the per-questionnaire tendency (value, cut-offs, tag, text) used in the done card, list-mode result slot, evaluation page and report column. Cut-offs are documented in the README table.
- `reportHtml()` builds the doctor report; `reportText()` derives the copy-to-clipboard text from that same HTML.
- Encrypted backup: PBKDF2-SHA-256 (600k iterations) + AES-256-GCM via Web Crypto, JSON envelope with `format: 'kopf-sortiert-sicherung'`. Two steps on purpose (encrypt, then a separate tap downloads) so iOS Safari and the artifact viewer treat the download as user-initiated. Old unencrypted backups (objects with `answers`) still import.

## Online version (claude.ai artifact)

The app is also published as a claude.ai artifact. The artifact publish takes an HTML **fragment**: strip `<!doctype>`, `<html>`, `<head>`, `<body>` and the charset/viewport metas from `index.html`, and publish `styles.css`, `data.js`, `app.js` alongside as `files`, with `capabilities: {downloads: true}`.

Inside the artifact frame (`FRAMED`), `window.print()` and blob/`<a download>` downloads don't work:
- The print button is hidden there.
- File saving goes through `window.claude.use('downloads')` → `save({filename, data})`, falling back to a normal blob link outside the frame.

## Conventions

- **Language and tone:** UI copy is German and addresses the user with **du**. Exceptions:
  - the prepared questions *to the doctor* stay in **Sie**,
  - the doctor report stays neutral/third person.
- **Questionnaire wording:** items are the project's own paraphrases of copyrighted instruments (ASRS, WURS-K, DIVA-5, WRI, WFIRS, ADHS-SB). Don't paste original item texts. Only PHQ-9, GAD-7 and AUDIT-C follow the free originals.
- **Branding:** the `BRAND` constant (`BLsolutions`) feeds the start-page badge, footer and report credit. The wordmark is „Kopf sortiert.“ (the period is styled yellow).
- **Styling:** all colors are tokens on `:root`, repeated in both dark-mode blocks (`prefers-color-scheme` guarded by `:not([data-theme="light"])`, and `[data-theme="dark"]`). Text contrast was kept at ≥ 4.5:1.
- **iOS Safari constraints already solved — don't regress:**
  - on ≤ 860 px, nav and settings are `position: absolute` and scroll with the page (no inner scroll area, no `100vh`),
  - a `cursor: pointer` backdrop closes menus,
  - item cards use `div` + `role="radiogroup"`, not `fieldset`/`legend`.
