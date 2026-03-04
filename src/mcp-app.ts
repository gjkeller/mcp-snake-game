import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext
} from "@modelcontextprotocol/ext-apps";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import "./global.css";
import "./mcp-app.css";

type Direction = "up" | "down" | "left" | "right";
type WallMode = "walls" | "wrap";
type Difficulty = "easy" | "normal" | "hard" | "insane";

type Point = { x: number; y: number };
type ScoreEntry = {
  name: string;
  score: number;
  apples: number;
  durationMs: number;
  mode: WallMode;
  boardSize: number;
  createdAt: string;
};

const DIFFICULTY_TICK: Record<Difficulty, number> = {
  easy: 160,
  normal: 120,
  hard: 94,
  insane: 72
};

const DIRECTION_VECTOR: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

const OPPOSITE: Record<Direction, Direction> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left"
};

const boardCanvas = document.getElementById("board") as HTMLCanvasElement;
const canvasWrap = document.querySelector(".canvas-wrap") as HTMLDivElement;
const overlay = document.getElementById("overlay") as HTMLDivElement;
const overlayTitle = document.getElementById("overlay-title") as HTMLHeadingElement;
const overlayText = document.getElementById("overlay-text") as HTMLParagraphElement;
const scoreEl = document.getElementById("score") as HTMLElement;
const applesEl = document.getElementById("apples") as HTMLElement;
const speedEl = document.getElementById("speed") as HTMLElement;
const bestEl = document.getElementById("best") as HTMLElement;
const statusEl = document.getElementById("status") as HTMLElement;
const leaderboardEl = document.getElementById("leaderboard") as HTMLOListElement;
const setupPanel = document.getElementById("setup-panel") as HTMLDivElement;
const boardSizeEl = document.getElementById("board-size") as HTMLSelectElement;
const difficultyEl = document.getElementById("difficulty") as HTMLSelectElement;
const wallModeEl = document.getElementById("wall-mode") as HTMLSelectElement;
const playerNameEl = document.getElementById("player-name") as HTMLInputElement;
const startBtn = document.getElementById("start-btn") as HTMLButtonElement;
const pauseBtn = document.getElementById("pause-btn") as HTMLButtonElement;
const restartBtn = document.getElementById("restart-btn") as HTMLButtonElement;
const settingsBtn = document.getElementById("settings-btn") as HTMLButtonElement | null;

const app = new App({ name: "Snake MCP App", version: "1.0.0" });

const canvasContext = boardCanvas.getContext("2d");
if (!canvasContext) {
  throw new Error("Canvas 2D context unavailable");
}
const context: CanvasRenderingContext2D = canvasContext;

let boardSize = Number.parseInt(boardSizeEl.value, 10);
let difficulty: Difficulty = difficultyEl.value as Difficulty;
let wallMode: WallMode = wallModeEl.value as WallMode;
let snake: Point[] = [];
let apple: Point = { x: 0, y: 0 };
let direction: Direction = "right";
let queuedDirection: Direction = "right";
let running = false;
let paused = false;
let gameOver = false;
let score = 0;
let apples = 0;
let best = 0;
let settingsOpen = false;
let startedAt = 0;
let tickTimer: number | undefined;
let lastLeaderboard: ScoreEntry[] = [];
let hostConnected = false;
let lastCanvasPixelSize = -1;

function randomInt(max: number): number {
  return Math.floor(Math.random() * max);
}

function asKey(point: Point): string {
  return `${point.x}:${point.y}`;
}

function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function updateHud(): void {
  scoreEl.textContent = String(score);
  applesEl.textContent = String(apples);
  bestEl.textContent = String(best);
  const speedFactor = (DIFFICULTY_TICK.easy / currentTickMs()).toFixed(2);
  speedEl.textContent = `${speedFactor}x`;
}

function currentTickMs(): number {
  const base = DIFFICULTY_TICK[difficulty];
  const bonus = Math.min(40, apples * 2);
  return Math.max(42, base - bonus);
}

function showOverlay(title: string, text: string): void {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlay.classList.remove("hidden");
}

function hideOverlay(): void {
  overlay.classList.add("hidden");
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function resizeBoardToFit(): void {
  const wrapRect = canvasWrap.getBoundingClientRect();
  const target = Math.max(64, Math.floor(Math.min(wrapRect.width - 12, wrapRect.height - 12)));
  if (target === lastCanvasPixelSize) return;
  lastCanvasPixelSize = target;
  boardCanvas.style.width = `${target}px`;
  boardCanvas.style.height = `${target}px`;
}

function syncLayoutForPlayState(): void {
  const activePlay = running && !paused && !gameOver;
  const showSetup = !activePlay && settingsOpen;
  setupPanel.classList.toggle("hidden", !showSetup);
  if (settingsBtn) {
    settingsBtn.textContent = showSetup ? "Hide" : "Settings";
  }
  window.requestAnimationFrame(() => {
    resizeBoardToFit();
  });
}

function pickFreeCell(blocked: Set<string>): Point {
  for (let attempts = 0; attempts < 1000; attempts += 1) {
    const point = { x: randomInt(boardSize), y: randomInt(boardSize) };
    if (!blocked.has(asKey(point))) return point;
  }
  return { x: 0, y: 0 };
}

function spawnApple(): void {
  const blocked = new Set(snake.map(asKey));
  apple = pickFreeCell(blocked);
}

function resetRound(): void {
  boardSize = Number.parseInt(boardSizeEl.value, 10);
  difficulty = difficultyEl.value as Difficulty;
  wallMode = wallModeEl.value as WallMode;

  const center = Math.floor(boardSize / 2);
  snake = [
    { x: center - 2, y: center },
    { x: center - 1, y: center },
    { x: center, y: center }
  ];
  direction = "right";
  queuedDirection = "right";
  score = 0;
  apples = 0;
  spawnApple();
  gameOver = false;
  paused = false;
  running = false;
  syncLayoutForPlayState();
  updateHud();
  draw();
}

function setDirection(next: Direction): void {
  if (OPPOSITE[next] === direction) return;
  queuedDirection = next;
}

function clearLoop(): void {
  if (tickTimer !== undefined) {
    window.clearTimeout(tickTimer);
    tickTimer = undefined;
  }
}

function scheduleTick(): void {
  clearLoop();
  tickTimer = window.setTimeout(() => {
    if (!running || paused || gameOver) return;
    step();
    draw();
    scheduleTick();
  }, currentTickMs());
}

function stopGame(): void {
  running = false;
  paused = false;
  clearLoop();
  syncLayoutForPlayState();
}

function applyMove(point: Point): Point {
  if (wallMode === "wrap") {
    return {
      x: (point.x + boardSize) % boardSize,
      y: (point.y + boardSize) % boardSize
    };
  }
  return point;
}

function isOutOfBounds(point: Point): boolean {
  return point.x < 0 || point.x >= boardSize || point.y < 0 || point.y >= boardSize;
}

function die(): void {
  gameOver = true;
  running = false;
  clearLoop();
  syncLayoutForPlayState();
  showOverlay("Game Over", "Press Enter or Restart");
  setStatus("Game over.");
  void saveScore().catch((error) => {
    console.error("Failed to save score:", error);
  });
}

function step(): void {
  direction = queuedDirection;
  const delta = DIRECTION_VECTOR[direction];
  let nextHead = {
    x: snake[snake.length - 1].x + delta.x,
    y: snake[snake.length - 1].y + delta.y
  };

  if (wallMode === "walls" && isOutOfBounds(nextHead)) {
    die();
    return;
  }

  nextHead = applyMove(nextHead);

  if (snake.some((cell) => pointsEqual(cell, nextHead))) {
    die();
    return;
  }

  snake.push(nextHead);
  if (pointsEqual(nextHead, apple)) {
    apples += 1;
    score += 10 + Math.floor(apples / 4) * 2;
    spawnApple();
    setStatus(`Apple eaten. Keep going.`);
  } else {
    snake.shift();
  }

  updateHud();
}

function drawCell(cell: Point, color: string, inset = 1): void {
  const px = Math.floor(boardCanvas.width / boardSize);
  const py = Math.floor(boardCanvas.height / boardSize);
  context.fillStyle = color;
  context.fillRect(
    cell.x * px + inset,
    cell.y * py + inset,
    px - inset * 2,
    py - inset * 2
  );
}

function drawGrid(): void {
  context.fillStyle = "#0b0f14";
  context.fillRect(0, 0, boardCanvas.width, boardCanvas.height);
  context.strokeStyle = "#19202a";
  context.lineWidth = 1;
  const stepX = Math.floor(boardCanvas.width / boardSize);
  const stepY = Math.floor(boardCanvas.height / boardSize);
  for (let i = 0; i <= boardSize; i += 1) {
    const x = i * stepX + 0.5;
    const y = i * stepY + 0.5;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, boardCanvas.height);
    context.stroke();
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(boardCanvas.width, y);
    context.stroke();
  }
}

function draw(): void {
  drawGrid();
  drawCell(apple, "#ff5b6e", 2);
  for (let i = 0; i < snake.length; i += 1) {
    const segment = snake[i];
    const color = i === snake.length - 1 ? "#8cff9f" : "#48d77c";
    drawCell(segment, color, 1);
  }
}

function startGame(): void {
  if (running && !paused) return;
  if (gameOver) {
    resetRound();
  }
  if (!startedAt || gameOver) {
    startedAt = Date.now();
  }
  running = true;
  paused = false;
  settingsOpen = false;
  syncLayoutForPlayState();
  hideOverlay();
  setStatus("Running.");
  scheduleTick();
}

function togglePause(): void {
  if (!running && !paused) return;
  paused = !paused;
  if (paused) {
    clearLoop();
    syncLayoutForPlayState();
    showOverlay("Paused", "Press Space to continue");
    setStatus("Paused.");
  } else {
    syncLayoutForPlayState();
    hideOverlay();
    setStatus("Running.");
    scheduleTick();
  }
}

function restartGame(): void {
  clearLoop();
  resetRound();
  startedAt = Date.now();
  running = true;
  paused = false;
  settingsOpen = false;
  syncLayoutForPlayState();
  hideOverlay();
  setStatus("Running.");
  scheduleTick();
}

function normalizeScore(value: unknown): ScoreEntry | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ScoreEntry>;
  if (
    typeof candidate.name !== "string" ||
    typeof candidate.score !== "number" ||
    typeof candidate.apples !== "number" ||
    typeof candidate.durationMs !== "number" ||
    (candidate.mode !== "walls" && candidate.mode !== "wrap") ||
    typeof candidate.boardSize !== "number" ||
    typeof candidate.createdAt !== "string"
  ) {
    return null;
  }
  return candidate as ScoreEntry;
}

function getStructuredLeaderboard(result: CallToolResult): ScoreEntry[] {
  const structured = result.structuredContent as { leaderboard?: unknown } | undefined;
  const entries = Array.isArray(structured?.leaderboard) ? structured.leaderboard : [];
  return entries.map(normalizeScore).filter((entry): entry is ScoreEntry => entry !== null);
}

function renderLeaderboard(scores: ScoreEntry[]): void {
  leaderboardEl.innerHTML = "";
  if (scores.length === 0) {
    leaderboardEl.innerHTML = "<li>No runs yet.</li>";
    best = Math.max(best, 0);
    updateHud();
    return;
  }
  for (const item of scores) {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${item.name}</strong> ${item.score} pts (${item.apples} apples, ${item.mode})`;
    leaderboardEl.append(li);
  }
  best = scores[0]?.score ?? best;
  updateHud();
}

async function refreshLeaderboard(): Promise<void> {
  if (!hostConnected) return;
  const result = await app.callServerTool({
    name: "snake_leaderboard",
    arguments: { limit: 10 }
  });
  const scores = getStructuredLeaderboard(result);
  lastLeaderboard = scores;
  renderLeaderboard(scores);
}

async function saveScore(): Promise<void> {
  if (!hostConnected || score <= 0) return;
  const durationMs = Math.max(0, Date.now() - startedAt);
  const response = await app.callServerTool({
    name: "snake_save_score",
    arguments: {
      name: (playerNameEl.value || "player").slice(0, 16),
      score,
      apples,
      durationMs,
      mode: wallMode,
      boardSize
    }
  });
  const scores = getStructuredLeaderboard(response);
  if (scores.length > 0) {
    lastLeaderboard = scores;
    renderLeaderboard(scores);
  } else {
    await refreshLeaderboard();
  }
}

function handleHostContextChanged(hostContext: McpUiHostContext): void {
  if (hostContext.theme) applyDocumentTheme(hostContext.theme);
  if (hostContext.styles?.variables) applyHostStyleVariables(hostContext.styles.variables);
  if (hostContext.styles?.css?.fonts) applyHostFonts(hostContext.styles.css.fonts);
}

function mapKeyToDirection(key: string): Direction | null {
  switch (key.toLowerCase()) {
    case "arrowup":
    case "w":
      return "up";
    case "arrowdown":
    case "s":
      return "down";
    case "arrowleft":
    case "a":
      return "left";
    case "arrowright":
    case "d":
      return "right";
    default:
      return null;
  }
}

document.addEventListener("keydown", (event) => {
  const dir = mapKeyToDirection(event.key);
  if (dir) {
    event.preventDefault();
    if (!running && !gameOver) startGame();
    setDirection(dir);
    return;
  }
  if (event.key === " ") {
    event.preventDefault();
    togglePause();
    return;
  }
  if (event.key === "Enter" && gameOver) {
    event.preventDefault();
    restartGame();
  }
});

const handleStartIntent = (): void => {
  startGame();
};

startBtn.addEventListener("click", handleStartIntent);
pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", restartGame);
if (settingsBtn) {
  settingsBtn.addEventListener("click", () => {
    const activePlay = running && !paused && !gameOver;
    if (activePlay) return;
    settingsOpen = !settingsOpen;
    syncLayoutForPlayState();
  });
}

boardCanvas.addEventListener("click", () => {
  if (!running && !gameOver) {
    handleStartIntent();
  }
});

for (const input of [boardSizeEl, difficultyEl, wallModeEl]) {
  input.addEventListener("change", () => {
    if (running) {
      setStatus("Settings will apply after restart.");
      return;
    }
    resetRound();
    showOverlay("Ready?", "Press Start");
    setStatus("Settings updated.");
  });
}

app.onteardown = async () => {
  stopGame();
  return {};
};

app.ontoolresult = (result) => {
  const scores = getStructuredLeaderboard(result);
  if (scores.length > 0) {
    lastLeaderboard = scores;
    renderLeaderboard(scores);
    setStatus(`Loaded ${scores.length} leaderboard entries.`);
  }
};

app.onerror = (error) => {
  console.error(error);
  setStatus("Host connection issue. Running in local mode.");
};

app.onhostcontextchanged = handleHostContextChanged;

resetRound();
showOverlay("Ready?", "Press Start");
setStatus("Waiting to start...");
resizeBoardToFit();
window.addEventListener("resize", resizeBoardToFit);

void app.connect()
  .then(() => {
    hostConnected = true;
    const hostContext = app.getHostContext();
    if (hostContext) handleHostContextChanged(hostContext);
    return refreshLeaderboard();
  })
  .catch((error) => {
    console.error("App host connection failed:", error);
    hostConnected = false;
    if (lastLeaderboard.length === 0) {
      renderLeaderboard([]);
    }
  });
