# AGENTS.md

## Cursor Cloud specific instructions

This is a single-service Node.js/TypeScript MCP App (Snake game for Cursor Agent chat). No databases, Docker, or external services required.

### Key commands

See `README.md` and `package.json` scripts for standard commands. Quick reference:

- **Build**: `npm run build` — bundles `mcp-app.html` into `dist/mcp-app.html` (required before running the server)
- **Run (HTTP)**: `npm run start:http` — MCP server on `http://localhost:3001/mcp` (best for testing outside Cursor)
- **Run (stdio)**: `npm run start:stdio` — for Cursor MCP integration
- **Dev**: `npm run dev` — Vite watch + stdio server via `concurrently`
- **Type check**: `npx tsc --noEmit`

### Non-obvious caveats

- The server reads `dist/mcp-app.html` at runtime. You must run `npm run build` before `start:http` or `start:stdio`; otherwise `snake_open` will fail with a file-not-found error.
- No lint or test scripts are defined in `package.json`. Use `npx tsc --noEmit` for type checking.
- Scores persist to `data/snake-scores.json` (auto-created on first write, gitignored).
- To test MCP tools via curl, include header `Accept: application/json, text/event-stream` — the MCP Streamable HTTP transport rejects requests without it.
- The HTTP server uses Express 5 and listens on port 3001 by default (override with `PORT` env var).
