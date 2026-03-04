# MCP Apps in Cursor (research notes)

## Executive summary

- MCP Apps are an extension (`io.modelcontextprotocol/ui`) that let tools return interactive HTML UIs rendered inline in chat.
- Cursor documents support for the Apps extension under its MCP docs and treats it as progressive enhancement: tool output still works as normal structured/text content when UI cannot render.
- The core pattern is always:
  1. Tool registered with `_meta.ui.resourceUri`
  2. Matching `ui://...` resource registered and returned as `text/html;profile=mcp-app`
  3. UI app connects to host via `App` bridge and can call server tools bidirectionally.

## Source-backed findings

### 1) How Cursor positions MCP Apps

- Cursor's MCP docs explicitly list **Apps (extension) = Supported** and call out that MCP tools can return interactive UI.
- Cursor also documents `stdio`, `SSE`, and Streamable HTTP server transports, and supports project-level `.cursor/mcp.json`.
- For this project, `stdio` is the right local development target because it runs directly in the developer environment and avoids remote hosting.

### 2) MCP Apps protocol behavior to design around

- Tool metadata should include `_meta.ui.resourceUri` pointing to a `ui://` resource.
- Host may preload the UI resource before tool completion.
- Resource content is rendered sandboxed (iframe model for web hosts), with postMessage-based protocol for app/host interaction.
- Apps can call MCP tools via host mediation; this enables dynamic workflows such as score saving or live data refresh from inside the app.

### 3) Security and capability model

- Apps are sandboxed and isolated from host page state.
- Permissions and CSP can be declared through `_meta.ui` on resources if external network access is needed.
- If you can keep the app self-contained (single bundled HTML/JS/CSS), CSP complexity is minimized and startup is simpler.

### 4) Practical server patterns validated by examples/docs

- `registerAppTool(...)` and `registerAppResource(...)` helpers from `@modelcontextprotocol/ext-apps/server` normalize metadata compatibility.
- Return `structuredContent` in tool results for robust app parsing while preserving plain text fallback.
- Keep at least one model-visible tool that returns meaningful text so non-UI clients still get value.
- For app-internal actions, use `visibility: ["app"]` to prevent model misuse of internal utility tools.

## Implementation mapping for this repo

- Tool opening the game: `snake_open`
  - visible to model
  - attached to `ui://snake/game.html`
  - returns text + structured leaderboard payload
- App-internal persistence: `snake_save_score`
  - visible to app only
  - updates local score file
- Shared retrieval: `snake_leaderboard`
  - visible to model and app
  - enables status checks and in-UI refresh
- Resource registration:
  - URI `ui://snake/game.html`
  - MIME `text/html;profile=mcp-app`
  - content from built single-file bundle `dist/mcp-app.html`

## Transport decision

- Primary: `stdio` for Cursor local MCP integration (`.cursor/mcp.json`)
- Optional: Streamable HTTP at `/mcp` for host testing and compatibility checks outside Cursor

## Limits and caveats

- "Cursor 2.6" version-specific behavior is not deeply split out in public docs; support is documented at feature level in current MCP documentation.
- UI performance and responsiveness are still bounded by host iframe/runtime constraints.
- If future host behavior changes around permission prompts, tool visibility and CSP should be re-validated.
