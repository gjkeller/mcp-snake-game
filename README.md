# MCP Snake Game

Interactive Snake implemented as an MCP App, designed to run inside Cursor Agent chat.

## Quick start

1. Install dependencies:
   - `npm install`
2. Build the single-file app bundle:
   - `npm run build`
3. Ensure Cursor picks up `.cursor/mcp.json` (reload window if needed).
4. In Agent chat, ask:
   - `run snake_open`

The tool response opens the Snake UI inline in chat.

## Controls

- Move: Arrow keys or `WASD`
- Pause / resume: `Space`
- Restart after death: `Enter` (or click Restart)
- In-app settings:
  - board size
  - difficulty
  - wall mode (`walls` or `wrap`)
  - player name

## Multiplayer? No. Leaderboard? Yes.

The app writes high scores through an app-only tool:

- `snake_save_score` (visibility: app only)
- `snake_leaderboard` (for UI + model)

Scores persist locally to `data/snake-scores.json`.

## Scripts

- `npm run build` - bundle `mcp-app.html` into `dist/mcp-app.html`
- `npm run start:stdio` - run MCP server over stdio (Cursor setup)
- `npm run start:http` - run MCP server on `http://localhost:3001/mcp`
- `npm run dev` - watch UI bundle and run stdio server

## Architecture

- `server.ts`
  - registers three tools:
    - `snake_open`
    - `snake_save_score`
    - `snake_leaderboard`
  - registers `ui://snake/game.html` resource
- `main.ts`
  - transport bootstrap (`stdio` or Streamable HTTP)
- `mcp-app.html` + `src/mcp-app.ts`
  - interactive game UI rendered by MCP host

## Notes

- `snake_open` returns both text and structured content, so hosts without MCP App rendering still get useful output.
- UI can proactively call server tools (for score save/refresh), matching MCP Apps bidirectional flow.
