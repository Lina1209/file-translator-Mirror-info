# Mirror Info — source-verified page and data-flow map

**Reviewed branch:** `integration/graphify-knowledge-map`  
**Review date:** 2026-12-01  
**Purpose:** supplement the deterministic Graphify graph where HTML entry points and inline scripts are not represented as code nodes.

## Page inventory verified from checked-in source

| Page | Verified responsibilities | Script / data observations |
|---|---|---|
| `index.html` | Main book translator; file picker; source/target language selectors; progress and result UI | Loads JSZip, Mammoth, PDF.js, `api.js`, then `translator.js` |
| `book.html` | Reader and library interface | 80 KB single HTML file; includes two inline script blocks and six external scripts (Modernizr, jQuery, Turn.js, JSZip, Mammoth, PDF.js) |
| `account.html` | Account page | Page exists; behavior requires separate source inspection |
| `admin.html` | Admin page | Page exists; behavior requires separate source inspection |
| `text-tools.html` | Text tools page | Page exists; behavior requires separate source inspection |

## Translation path verified

1. `index.html` loads the main translator dependencies and `translator.js`.
2. `translator.js` accepts PDF, DOCX, EPUB and FB2 through format-specific extraction branches; other accepted text files are read as text.
3. The selected file is subject to a 100 MiB limit in the translator code; translation chunks are split around 2,200 characters with sentence/paragraph boundary preferences.
4. Chunk progress is stored in IndexedDB database `mirror_info_translation`, object store `chunks`.
5. Job identity includes file name, size, modification time, source language, target language and a fingerprint of extracted text.
6. Each translation chunk calls `AppAPI.translate` from `api.js`.
7. `api.js` calls the public `translate.googleapis.com/translate_a/single?client=gtx` endpoint from the browser, with a 25-second timeout and explicit HTTP 429 handling.

## Confirmed operational limitations

- The Google Translate endpoint is explicitly described in source as unofficial; it is not a supported, guaranteed production API.
- Browser-based translation depends on the user's network/browser and can be rate-limited.
- PDF files without a text layer require OCR; the current extractor reports that no text layer was found.
- The main translator UI says the exported result is TXT and original PDF/EPUB/DOCX layout is not preserved.
- The reader's behavior is substantially embedded in `book.html`, which explains why a code-only graph focused on standalone JS modules misses important UI and storage relationships.

## Reader-specific coverage note

The checked-in `book.html` contains inline JavaScript. The first inline block defines a browser-side shelf key named `mirror_reader_shelf_v1`; the second registers the service worker. This page should be treated as a major application module for future mapping, not as static presentation-only HTML. Inspect its full IndexedDB/import/open/save flow before making claims about reader persistence.

## Security and privacy boundary

This repository is a client-side book application. Graphify jobs must index repository source only. Never add user-selected book contents, local IndexedDB exports, browser caches, generated translations, or personal account data to the graph.
