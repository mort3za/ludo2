import { sql } from "drizzle-orm";
import { MAX_SEATS, TIMINGS, type GameState } from "@ludo/shared";
import type { GuestAuth } from "../auth/guest-auth.js";
import type { Db } from "../db/connection.js";
import { logger } from "../lib/logger.js";
import { insertRoom, getGame, getGameLog, getLatestCompletedGame } from "../db/repositories.js";

// Simple in-memory token bucket for rate limiting
interface TokenBucket {
  tokens: number;
  lastRefill: number;
}

class RateLimiter {
  private buckets = new Map<string, TokenBucket>();
  private readonly capacity: number;
  private readonly refillRate: number; // tokens per second

  constructor(capacity: number, requestsPerMinute: number) {
    this.capacity = capacity;
    this.refillRate = requestsPerMinute / 60;
  }

  isAllowed(key: string): boolean {
    const now = Date.now() / 1000;
    if (this.buckets.size > MAX_BUCKETS) this.pruneIdle(now);
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = { tokens: this.capacity, lastRefill: now };
      this.buckets.set(key, bucket);
    }

    // Refill tokens based on elapsed time
    const elapsed = now - bucket.lastRefill;
    bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsed * this.refillRate);
    bucket.lastRefill = now;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  /** Drop buckets idle long enough to be full again: they hold no state worth keeping. */
  private pruneIdle(now: number): void {
    const refillSeconds = this.capacity / this.refillRate;
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.lastRefill >= refillSeconds) this.buckets.delete(key);
    }
  }
}

/** Above this many buckets, idle ones are pruned so the map cannot grow without bound. */
const MAX_BUCKETS = 10_000;

const authLimiter = new RateLimiter(10, 10); // 10 requests per minute
const roomsLimiter = new RateLimiter(5, 5); // 5 requests per minute

/**
 * The client IP for rate limiting. Production sits behind a Cloudflare tunnel:
 * Cloudflare sets CF-Connecting-IP itself, and appends the real IP as the LAST
 * X-Forwarded-For entry — earlier entries are whatever the client sent, so
 * keying on the whole header let a client pick a fresh bucket per request.
 */
function getClientIp(req: Request): string {
  const cloudflare = req.headers.get("cf-connecting-ip");
  if (cloudflare) return cloudflare.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || "unknown";
}

/** Parse a JSON object body, or null when the body is not valid JSON or not an object. */
async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface HttpDeps {
  auth: GuestAuth;
  db: Db;
  /**
   * Per-IP rate limits on guest login and room create. On by default; the
   * server turns it off outside production, where every local client (dev,
   * e2e) shares one IP and would throttle the others.
   */
  rateLimit?: boolean;
}

export function createHttpHandler(deps: HttpDeps) {
  const { auth, db, rateLimit = true } = deps;
  const allowed = (limiter: RateLimiter, req: Request) =>
    !rateLimit || limiter.isAllowed(getClientIp(req));

  return async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const method = req.method;
    const start = Date.now();

    const logResponse = (response: Response) => {
      const duration = Date.now() - start;
      logger.info("HTTP request", {
        method,
        path: url.pathname,
        status: response.status,
        duration,
      });
      return response;
    };

    // --- Health ---
    if (url.pathname === "/healthz" && method === "GET") {
      try {
        // Check DB connectivity with a simple query
        db.run(sql`SELECT 1`);
        return logResponse(Response.json({ ok: true }));
      } catch {
        return logResponse(Response.json({ ok: false }, { status: 503 }));
      }
    }

    // --- Guest Auth: Issue ---
    if (url.pathname === "/auth/guest" && method === "POST") {
      if (!allowed(authLimiter, req)) {
        return logResponse(
          Response.json(
            { error: "rate-limited" },
            { status: 429, headers: { "Retry-After": "60" } },
          ),
        );
      }
      const playerId = crypto.randomUUID();
      const token = await auth.issue(playerId);
      return logResponse(Response.json({ token, playerId }));
    }

    // --- Guest Auth: Refresh ---
    if (url.pathname === "/auth/refresh" && method === "POST") {
      const body = await readJsonObject(req);
      if (!body) {
        return logResponse(Response.json({ error: "invalid-body" }, { status: 400 }));
      }
      const token = typeof body["token"] === "string" ? body["token"] : "";
      if (!token) {
        return logResponse(Response.json({ error: "missing-token" }, { status: 400 }));
      }
      const result = await auth.refresh(token);
      if (!result.ok) {
        return logResponse(Response.json({ error: result.error }, { status: 401 }));
      }
      return logResponse(Response.json({ token: result.token }));
    }

    // --- Room Create ---
    if (url.pathname === "/rooms" && method === "POST") {
      if (!allowed(roomsLimiter, req)) {
        return logResponse(
          Response.json(
            { error: "rate-limited" },
            { status: 429, headers: { "Retry-After": "60" } },
          ),
        );
      }
      const identity = await extractAuth(req, auth);
      if (!identity) {
        return logResponse(Response.json({ error: "unauthorized" }, { status: 401 }));
      }

      let bots = 0;
      const contentType = req.headers.get("content-type") ?? "";
      if (req.body && contentType.includes("application/json")) {
        const body = await readJsonObject(req);
        if (!body) {
          return logResponse(Response.json({ error: "invalid-body" }, { status: 400 }));
        }

        const rawBots = body["bots"];
        if (rawBots !== undefined) {
          if (
            typeof rawBots !== "number" ||
            !Number.isInteger(rawBots) ||
            rawBots < 0 ||
            rawBots > 3
          ) {
            return logResponse(Response.json({ error: "invalid-bots" }, { status: 400 }));
          }
          bots = rawBots;
        }
      }

      // Board size is derived from the actual players at game start; the room
      // simply holds up to MAX_SEATS members during the lobby.
      const roomId = crypto.randomUUID();
      insertRoom(db, roomId, MAX_SEATS, bots, new Date()).run();
      return logResponse(Response.json({ roomId }, { status: 201 }));
    }

    // --- Game History ---
    const historyMatch = url.pathname.match(/^\/games\/([^/]+)\/history$/);
    if (historyMatch && method === "GET") {
      const identity = await extractAuth(req, auth);
      if (!identity) {
        return logResponse(Response.json({ error: "unauthorized" }, { status: 401 }));
      }
      const gameId = historyMatch[1]!;
      const game = getGame(db, gameId);
      if (!game) {
        return logResponse(Response.json({ error: "not-found" }, { status: 404 }));
      }
      const rows = getGameLog(db, gameId);
      const entries = rows.map((r: { entry: unknown }) => r.entry);
      return logResponse(Response.json({ entries }));
    }

    // --- Post-game Result ---
    // Serve a finished game's final state (standings) from its persisted
    // snapshot for the post-game window. Reads only from the DB, so the result
    // survives page refreshes, shared links, and server restarts — independent
    // of any live in-memory session.
    const resultMatch = url.pathname.match(/^\/rooms\/([^/]+)\/result$/);
    if (resultMatch && method === "GET") {
      const identity = await extractAuth(req, auth);
      if (!identity) {
        return logResponse(Response.json({ error: "unauthorized" }, { status: 401 }));
      }
      const roomId = resultMatch[1]!;
      const game = getLatestCompletedGame(db, roomId);
      if (!game || !game.snapshot || !game.completedAt) {
        return logResponse(Response.json({ error: "not-found" }, { status: 404 }));
      }
      const endedAt = game.completedAt.getTime();
      if (Date.now() - endedAt > TIMINGS.postGameWindow) {
        return logResponse(Response.json({ error: "expired" }, { status: 410 }));
      }
      let state: GameState | undefined;
      try {
        state = (JSON.parse(game.snapshot) as { state?: GameState }).state;
      } catch {
        state = undefined;
      }
      if (!state || state.status !== "finished") {
        return logResponse(Response.json({ error: "not-found" }, { status: 404 }));
      }
      return logResponse(Response.json({ state, endedAt }));
    }

    return logResponse(new Response("Not Found", { status: 404 }));
  };
}

async function extractAuth(req: Request, auth: GuestAuth): Promise<{ playerId: string } | null> {
  const header = req.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice(7);
  const result = await auth.verify(token);
  if (!result.ok) return null;
  return { playerId: result.playerId };
}
