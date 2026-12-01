# Graphify pilot for Mirror Info

The isolated branch `integration/graphify-knowledge-map` adds a code-only Graphify workflow.

- Workflow: `.github/workflows/mirror-info-graphify.yml`
- Exclusions: `.graphifyignore`
- Graphify package: `graphifyy[web,sql]==0.9.124`
- Python: 3.12
- Build mode: `graphify extract . --code-only`
- Artifact retention: 3 days

## Scope

The graph should map the translator's import, extraction, chunking, translation, retry/resume, IndexedDB persistence, reader and text-tools code paths.

The graph is an index for engineering discovery, not runtime telemetry or proof that Google Translate's unofficial web interface is available. It must not include users' uploaded books, browser IndexedDB, secrets, generated output or private files.

## Validation still required

- Run the workflow manually from GitHub Actions on this branch.
- Inspect graph coverage and source locations.
- Ask representative questions about PDF/EPUB/DOCX/FB2 imports, chunk resume, translation retry and reader library persistence.
- Compare each answer with source code.
- Measure tokens, correctness and latency before claiming savings.
- Do not add a production MCP server until the local/read-only pilot passes.

No change is made to `main`, GitHub Pages/Vercel deployment, user book storage or translator runtime.


## First pilot result — 2026-12-01

The GitHub Actions run completed successfully with Graphify `0.9.124` on Python 3.12.

- Graph: 102 nodes, 116 edges.
- Source files represented: 10.
- Main code files represented: `app.js`, `translator.js`, `translate-core.js`, `api.js`, `calculator.js`, `admin.js`, `order.js`, `sw.js`, and `manifest.json`, plus the workflow itself.
- The graph includes extracted symbols such as `readBook()`, `getSavedChunk()`, `saveChunk()`, `translateChunk()`, and `translate()`.
- Artifact: private Actions artifact with 3-day retention.

### Coverage limitation found

The first code-only graph did not represent the HTML pages or CSS as first-class source nodes. This means it is useful for tracing JavaScript translation and IndexedDB-resume logic, but it is not yet a complete map of the user journey, reader UI or file-format import entry points.

The workflow file itself also appears in the graph. This is harmless for the pilot but should be excluded from future production graph builds to reduce noise.

### Source spot-check

A manual read of `translator.js` confirms:
- a 100 MiB upload limit;
- chunk size of 2,200 characters;
- IndexedDB database `mirror_info_translation`, store `chunks`;
- saved chunk lookup and persistence;
- SHA-256-based job fingerprinting with a fallback;
- retry/resume-related logic further in the translation flow.

A read of `api.js` confirms translation currently calls the public, unofficial `translate.googleapis.com` endpoint directly from the browser with a 25-second timeout and HTTP 429 handling. This is not a guaranteed production API.

The graph is an index, not proof of behavior. The source files were manually checked for these spot-checks. A full import/reader audit and a baseline-vs-Graphify token/accuracy benchmark remain outstanding.
