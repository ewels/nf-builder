import { SITE_URL } from "./site-url.ts";

/**
 * Absolute URLs that appear in the built app but are never fetched, so the IO-41 host scan skips them.
 * This is NOT the runtime allow-list (scripts/allow-list.ts) and grants no network access; the CSP still blocks them.
 * Add an entry only for a URL the app never requests: an XML namespace identifier, a docs link in an error
 * message, or (later) a link the user opens in a new tab. Give the reason; prefer "exact" or the narrowest prefix.
 */
export type NonFetchedUrl = {
  match: "exact" | "prefix";
  url: string;
  reason: string;
};

// kept apart so this file holds no hard-coded base-path segment (base-path.test.ts)
const PROJECT = "nf-builder";

export const NON_FETCHED_URLS: readonly NonFetchedUrl[] = [
  {
    match: "exact",
    url: "https://github.com/settings/personal-access-tokens/new?name=nf-builder&description=Sync%20Nextflow%20pipelines%20from%20nf-builder&contents=write&workflows=write&repository_creation=write",
    reason:
      "TOKEN_PAGE_URL: the link in the GitHub account dialog (F-402, F-413), prefilled with the token name and permissions; the user opens it in a new tab, the app never fetches it",
  },
  {
    match: "exact",
    url: "http://www.w3.org/2000/svg",
    reason: "SVG namespace URI used by React DOM; an identifier, never fetched",
  },
  {
    match: "exact",
    url: "http://www.w3.org/1999/xlink",
    reason: "XLink namespace URI used by React DOM",
  },
  {
    match: "exact",
    url: "http://www.w3.org/1998/Math/MathML",
    reason: "MathML namespace URI used by React DOM",
  },
  {
    match: "exact",
    url: "http://www.w3.org/XML/1998/namespace",
    reason: "XML namespace URI used by React DOM",
  },
  {
    match: "exact",
    url: "http://www.w3.org/1999/xhtml",
    reason:
      "XHTML namespace URI used by d3-selection in React Flow; an identifier, never fetched",
  },
  {
    match: "exact",
    url: "http://www.w3.org/2000/xmlns/",
    reason:
      "XMLNS namespace URI used by d3-selection in React Flow; an identifier, never fetched",
  },
  {
    match: "exact",
    url: "https://reactflow.dev?utm_source=attribution",
    reason:
      "The React Flow attribution link, shown on the canvas and opened by the user in a new tab; the app never fetches it",
  },
  {
    match: "prefix",
    url: "https://reactflow.dev/",
    reason:
      "Help links in React Flow's error messages; shown as text, never fetched",
  },
  {
    match: "prefix",
    url: "https://react.dev/errors/",
    reason:
      "React production error messages link to their explanation; shown as text, never fetched",
  },
  {
    match: "prefix",
    url: "https://docs.seqera.io/nextflow/",
    reason:
      "Documentation links kept in the palette data (palette.json `docs`); and the config editor's docs links (F-601); the app does not fetch them",
  },
  {
    match: "exact",
    // pyodide.mjs builds it as `https://cdn.jsdelivr.net/pyodide/v${version}/full/`, so the scan reads it up to the `$`
    url: "https://cdn.jsdelivr.net/pyodide/v$",
    reason:
      "Pyodide's default package base in pyodide.mjs (F-607, ADR 0097); never used, because the worker passes indexURL and packageBaseUrl and the runtime is served from our own origin",
  },
  {
    match: "exact",
    url: "https://cdn.jsdelivr.net/pyodide/$",
    reason:
      "nf-metro's editor loads Pyodide from there only outside an iframe host (metro/playground/worker.js, F-727); here it reads runtime.json, which names our own origin",
  },
  {
    match: "exact",
    url: "https://seqeralabs.github.io/nf-metro/latest/guide/",
    reason:
      "The syntax guide link in metro/playground/index.html (F-727), in the source pane the embedded editor hides; never fetched",
  },
  {
    match: "exact",
    url: "https://seqeralabs.github.io/nf-metro/latest/nextflow/",
    reason:
      "A docs link in the DAG import dialog of metro/playground/index.html (F-727), which the embedded editor doesn't offer; never fetched",
  },
  {
    match: "exact",
    url: "https://github.com/seqeralabs/nf-metro",
    reason:
      "The About nf-metro link in the New project and Add metro map dialogs (F-607); opened by the user in a new tab, never fetched",
  },
  {
    match: "exact",
    url: "https://github.com/ewels/nf-docs",
    reason:
      "The nf-docs link beside Publish docs in the New project dialog (F-319, UX-60); opened by the user in a new tab, never fetched",
  },
  {
    match: "exact",
    url: `https://github.com/ewels/${PROJECT}/issues`,
    reason:
      "The Report a problem link of an import error (F-319, UX-61); opened by the user in a new tab, never fetched; no project data is put in it (IO-40)",
  },
  {
    match: "exact",
    url: SITE_URL,
    reason:
      "The Docs link in the header (ADR 0129); opened by the user in a new tab, never fetched",
  },
  {
    match: "exact",
    url: `${SITE_URL}/app/`,
    reason:
      "The canonical and og:url address in index.html; read by crawlers, never fetched by the app",
  },
  {
    match: "exact",
    url: `${SITE_URL}/og/index.png`,
    reason:
      "The share card (og:image) in index.html; fetched by link previews, never by the app",
  },
  {
    match: "exact",
    url: "https://github.com/$",
    reason:
      "The template of the Open on GitHub link (`https://github.com/${repo}`, the minifier keeps the `$`), which appends the repository the user typed (F-319, UX-61); opened in a new tab, never fetched",
  },
  {
    match: "exact",
    url: "https://code.visualstudio.com/docs/editor/codebasics#_multicursor-modifier",
    reason:
      "A docs link in a Monaco settings description (F-208); shown as text, never fetched",
  },
  {
    match: "exact",
    url: "https://code.visualstudio.com/docs/editor/codebasics#_find-and-replace",
    reason:
      "A docs link in a Monaco message (F-208); shown as text, never fetched",
  },
  {
    match: "exact",
    url: "https://github.com/microsoft/monaco-editor#faq",
    reason:
      "A link in a Monaco console warning (F-208); logged as text, never fetched",
  },
  {
    match: "exact",
    url: "https://github.com/microsoft/vscode/issues/new",
    reason:
      "Monaco's product-configuration report-issue URL (F-208); never opened or fetched by the app",
  },
  {
    match: "exact",
    url: "https://github.com/microsoft/vscode/blob/main/LICENSE.txt",
    reason:
      "Monaco's product-configuration licence URL (F-208); never opened or fetched by the app",
  },
  {
    match: "exact",
    url: "https://github.com/markedjs/marked.",
    reason:
      "Text in a marked error message, inside Monaco (F-208) and in our own copy of marked (F-605); never fetched",
  },
  {
    match: "exact",
    url: "https://microsoft.com",
    reason: "Sample markdown in a Monaco string helper (F-208); never fetched",
  },
  {
    match: "exact",
    url: "https://github.com/microsoft/vscode/issues/103170",
    reason:
      "A comment in CSS inside a JavaScript string that Monaco injects for its menus (F-208); never fetched",
  },
  {
    match: "prefix",
    url: "http://www.w3.org/2001/XMLSchema#",
    reason:
      "XML Schema datatype identifiers (#string, #int, ...) inside elkjs's worker (F-207); identifiers, never fetched",
  },
  {
    match: "exact",
    url: "http://www.eclipse.org/elk/ElkGraph",
    reason:
      "ELK Graph model namespace URI inside elkjs's worker (F-207); an identifier, never fetched",
  },
  {
    match: "exact",
    url: "http://www.eclipse.org/emf/2002/Ecore",
    reason:
      "Ecore namespace URI inside elkjs's worker (F-207); an identifier, never fetched",
  },
  {
    match: "exact",
    url: "http://www.eclipse.org/emf/2003/XMLType",
    reason:
      "EMF XMLType namespace URI inside elkjs's worker (F-207); an identifier, never fetched",
  },
  {
    match: "exact",
    url: "http:///org/eclipse/emf/ecore/util/ExtendedMetaData",
    reason:
      "EMF annotation source identifier inside elkjs's worker (F-207); not a network address, never fetched",
  },
  {
    match: "exact",
    url: "https://rolldown.rs/in-depth/bundling-cjs#require-external-modules",
    reason:
      "Text of Rolldown's `require` shim error, in the shared runtime chunk that elkjs's CommonJS entry makes necessary (F-207); shown as text, never fetched",
  },
  {
    match: "exact",
    url: "https://prosemirror.net/docs/guide/#generatable",
    reason:
      "Text of a prosemirror-model error message in the docs preview chunk (F-726, ADR 0140); shown as text, never fetched",
  },
  {
    match: "prefix",
    url: "https://json-schema.org/draft/2020-12/",
    reason:
      "Schema and vocabulary identifiers ($id, $vocabulary) in the precompiled 2020-12 meta-schema validator (F-602, FI-12), and the $schema value of a new nextflow_schema.json; identifiers, never fetched",
  },
];
