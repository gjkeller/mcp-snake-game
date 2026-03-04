import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const DIST_DIR = import.meta.filename.endsWith(".ts")
  ? path.join(import.meta.dirname, "dist")
  : path.resolve(import.meta.dirname, "..");

const ROOT_DIR = import.meta.filename.endsWith(".ts")
  ? import.meta.dirname
  : path.resolve(import.meta.dirname, "..");

const SCORES_FILE = path.join(ROOT_DIR, "data", "snake-scores.json");
const SNAKE_RESOURCE_URI = "ui://snake/game.v4.html";

type ScoreEntry = {
  name: string;
  score: number;
  apples: number;
  durationMs: number;
  mode: "walls" | "wrap";
  boardSize: number;
  createdAt: string;
};

function normalizeEntry(entry: ScoreEntry): ScoreEntry {
  return {
    ...entry,
    name: sanitizeName(entry.name),
    score: Math.max(0, Math.floor(entry.score)),
    apples: Math.max(0, Math.floor(entry.apples)),
    durationMs: Math.max(0, Math.floor(entry.durationMs))
  };
}

function sanitizeName(name: string): string {
  const trimmed = name.trim().slice(0, 16);
  if (!trimmed) {
    return "anonymous";
  }
  return trimmed.replace(/[^\w\- ]/g, "");
}

function rankScores(scores: ScoreEntry[]): ScoreEntry[] {
  return [...scores]
    .map(normalizeEntry)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.apples !== a.apples) return b.apples - a.apples;
      if (a.durationMs !== b.durationMs) return a.durationMs - b.durationMs;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
}

async function readScores(): Promise<ScoreEntry[]> {
  try {
    const raw = await fs.readFile(SCORES_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => typeof item === "object" && item !== null) as ScoreEntry[];
  } catch {
    return [];
  }
}

async function writeScores(scores: ScoreEntry[]): Promise<void> {
  await fs.mkdir(path.dirname(SCORES_FILE), { recursive: true });
  await fs.writeFile(SCORES_FILE, JSON.stringify(rankScores(scores).slice(0, 200), null, 2), "utf-8");
}

async function getLeaderboard(limit = 10): Promise<ScoreEntry[]> {
  return rankScores(await readScores()).slice(0, Math.max(1, Math.min(50, limit)));
}

function scoreToTextTable(scores: ScoreEntry[]): string {
  if (scores.length === 0) return "No scores saved yet.";
  return scores
    .map((entry, index) => {
      const seconds = (entry.durationMs / 1000).toFixed(1).padStart(5, " ");
      return `${String(index + 1).padStart(2, " ")}. ${entry.name.padEnd(16, " ")}  score=${String(entry.score).padStart(4, " ")}  apples=${String(entry.apples).padStart(3, " ")}  time=${seconds}s  mode=${entry.mode}`;
    })
    .join("\n");
}

export function createServer(): McpServer {
  const server = new McpServer({
    name: "Snake MCP App Server",
    version: "1.0.0"
  });

  registerAppTool(
    server,
    "snake_open",
    {
      title: "Open Snake",
      description: "Launch an interactive Snake game in chat.",
      inputSchema: {},
      outputSchema: z.object({
        headline: z.string(),
        controls: z.array(z.string()),
        leaderboard: z.array(
          z.object({
            name: z.string(),
            score: z.number(),
            apples: z.number(),
            durationMs: z.number(),
            mode: z.enum(["walls", "wrap"]),
            boardSize: z.number(),
            createdAt: z.string()
          })
        )
      }),
      _meta: {
        ui: {
          resourceUri: SNAKE_RESOURCE_URI
        }
      }
    },
    async (): Promise<CallToolResult> => {
      const leaderboard = await getLeaderboard(10);
      return {
        content: [
          {
            type: "text",
            text: [
              "Snake loaded. Use Arrow keys or WASD to move.",
              "Space pauses, Enter restarts after game-over.",
              "",
              "Top scores:",
              scoreToTextTable(leaderboard)
            ].join("\n")
          }
        ],
        structuredContent: {
          headline: "Snake loaded",
          controls: [
            "Move: Arrow keys or WASD",
            "Pause/Resume: Space",
            "Restart: Enter",
            "Mode switch: use controls in the app"
          ],
          leaderboard
        }
      };
    }
  );

  registerAppTool(
    server,
    "snake_save_score",
    {
      title: "Save Snake Score",
      description: "Persist a completed game score.",
      inputSchema: {
        name: z.string().min(1).max(16),
        score: z.number().int().nonnegative(),
        apples: z.number().int().nonnegative(),
        durationMs: z.number().int().nonnegative(),
        mode: z.enum(["walls", "wrap"]),
        boardSize: z.number().int().positive().max(64)
      },
      outputSchema: z.object({
        saved: z.boolean(),
        leaderboard: z.array(
          z.object({
            name: z.string(),
            score: z.number(),
            apples: z.number(),
            durationMs: z.number(),
            mode: z.enum(["walls", "wrap"]),
            boardSize: z.number(),
            createdAt: z.string()
          })
        )
      }),
      _meta: {
        ui: {
          resourceUri: SNAKE_RESOURCE_URI,
          visibility: ["app"]
        }
      }
    },
    async (args): Promise<CallToolResult> => {
      const current = await readScores();
      const entry: ScoreEntry = normalizeEntry({
        name: sanitizeName(args.name),
        score: args.score,
        apples: args.apples,
        durationMs: args.durationMs,
        mode: args.mode,
        boardSize: args.boardSize,
        createdAt: new Date().toISOString()
      });
      current.push(entry);
      await writeScores(current);
      const leaderboard = await getLeaderboard(10);
      return {
        content: [{ type: "text", text: "Score saved." }],
        structuredContent: { saved: true, leaderboard }
      };
    }
  );

  registerAppTool(
    server,
    "snake_leaderboard",
    {
      title: "Snake Leaderboard",
      description: "Read the Snake high-score table.",
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional()
      },
      outputSchema: z.object({
        leaderboard: z.array(
          z.object({
            name: z.string(),
            score: z.number(),
            apples: z.number(),
            durationMs: z.number(),
            mode: z.enum(["walls", "wrap"]),
            boardSize: z.number(),
            createdAt: z.string()
          })
        )
      }),
      _meta: {
        ui: {
          resourceUri: SNAKE_RESOURCE_URI
        }
      }
    },
    async (args): Promise<CallToolResult> => {
      const leaderboard = await getLeaderboard(args.limit ?? 10);
      return {
        content: [{ type: "text", text: scoreToTextTable(leaderboard) }],
        structuredContent: { leaderboard }
      };
    }
  );

  registerAppResource(
    server,
    "Snake Game",
    SNAKE_RESOURCE_URI,
    { mimeType: RESOURCE_MIME_TYPE },
    async (): Promise<ReadResourceResult> => {
      const html = await fs.readFile(path.join(DIST_DIR, "mcp-app.html"), "utf-8");
      return {
        contents: [
          {
            uri: SNAKE_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html
          }
        ]
      };
    }
  );

  return server;
}
