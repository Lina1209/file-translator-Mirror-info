# Graphify coverage and evaluation — Mirror Info

**Branch:** `integration/graphify-knowledge-map`  
**Graphify pin:** `graphifyy[web,sql]==0.9.124`  
**Mode:** deterministic `--code-only`; no semantic LLM extraction  
**Status:** source inventory and test plan; not yet a measured benchmark

## Why the first graph is incomplete

The successful pilot contains 102 nodes, 116 edges and 10 source files. The repository also contains important HTML and CSS files that are not first-class nodes in this code-only graph. Do not interpret the graph as a complete map of the user interface.

Important UI and entry-point files found in the repository tree:

| File | Role to verify in source |
|---|---|
| `index.html` | Main book-upload and translation page; file input, source/target language controls, progress and result UI; loads `api.js` and `translator.js` |
| `book.html` | Reader/library UI; large single-page HTML with embedded styles and reader controls |
| `account.html` | Account page |
| `admin.html` | Admin page |
| `text-tools.html` | Text tools page |
| `style.css`, `styles.css` | Stylesheets; not business-logic authority |

The main translator entry point is `index.html`, which loads JSZip, Mammoth, PDF.js, `api.js`, and `translator.js`. The reader has a separate page and its own client-side logic. This relationship is visible in source HTML but is not fully represented by the initial graph.

## Safe coverage improvement

1. Keep `--code-only` as the deterministic baseline.
2. Do not point Graphify at user-uploaded EPUB/PDF/DOCX/TXT files, browser storage, exported books, local caches, secrets or runtime logs.
3. Before enabling any non-code or semantic parser, verify the exact parser behavior and CLI options against the pinned Graphify release. Do not guess flags or broaden extraction to the whole workspace.
4. If HTML is still not represented, add a small manually maintained page-to-script inventory (like the table above) and verify it against the checked-in HTML. This is safer than indexing arbitrary HTML or user content.
5. Keep graph outputs as short-lived private CI artifacts until persistent storage and access controls are designed.

## Evaluation questions

For each question, ask Graphify first, record the answer and cited paths/symbols, then inspect the authoritative source file. Mark each claim **verified**, **partly verified**, **not found**, or **incorrect**.

| ID | Question | Primary source files to verify |
|---|---|---|
| MI-01 | Which UI file accepts a book upload, and which scripts does it load? | `index.html` |
| MI-02 | What formats and size limit are accepted, and where is validation performed? | `index.html`, `translator.js` |
| MI-03 | How is text extracted from PDF, EPUB, DOCX, FB2, TXT and Markdown? | `translator.js`, `index.html` |
| MI-04 | How are translation chunks identified and resumed after reload? | `translator.js` |
| MI-05 | Where are completed chunks persisted, and what keys identify a job? | `translator.js` |
| MI-06 | What endpoint is called for translation, what timeout/retry behavior exists, and what does HTTP 429 do? | `api.js`, `translate-core.js` |
| MI-07 | What output format is generated, and is original document layout preserved? | `index.html`, `translator.js` |
| MI-08 | How does the reader import, store, list and reopen books? | `book.html` and reader scripts found in its source |
| MI-09 | Which pages expose account/admin/text tools entry points? | `index.html`, `account.html`, `admin.html`, `text-tools.html` |
| MI-10 | What happens when the browser closes or a translation request fails mid-job? | `translator.js`, `api.js`, `sw.js` |

## Acceptance criteria

- Every answer has exact file path and line evidence from the source.
- No claim is accepted solely because Graphify returned it.
- No user book contents or private runtime data appear in graph artifacts.
- A graph miss is recorded as a coverage gap, not filled with guesswork.
- Benchmark only after a baseline without Graphify is captured using the same questions and same model.
- Report token counts, latency, correctness and evidence precision separately; do not claim a token-saving percentage without measurements.
