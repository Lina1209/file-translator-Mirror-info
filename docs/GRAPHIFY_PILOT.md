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
