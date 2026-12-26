# 🏏 Krikbuzz Live — Real-Time Cricket Match Centre with AI

A mobile-first, real-time cricket match centre engineered for sub-second ball fan-out, lossless reconnect replay, over predictions with live leaderboard, AI-moderated fan chat, grounded ball-by-ball commentary, and **Ask the Match** Q&A.

---

## ✨ Features

### Mandatory Requirements (M1–M7)
- **M1 · Auth & Roles**: Secure `scrypt` password hashing with per-user random salt + HMAC-SHA256 JWT bearer tokens. Public signup is **always** forced to `fan`; `POST /api/matches/:id/simulate` strictly enforces `admin` role server-side (`401` / `403`).
- **M2 · Sequenced Live Feed & Exact Scorecard**: Every delivery gets an atomically incrementing `seq` per match stored in SQLite (`WAL` mode). Pure deterministic `cricketEngine.js` computes runs, wickets, **legal balls only** overs (`wides`/`noballs` excluded from over count), run rate, target/RRR, extras breakdown, partnerships, fall of wickets, and bowling figures (run outs do not credit bowlers).
- **M3 · Realtime WebSocket Hub & Lossless Replay**: `/ws?matchId=<id>&since=<seq>` fans out every ball in `< 50 ms` locally (verified with 50 concurrent clients). Reconnecting clients send `since=<lastSeq>` and receive every missed ball strictly in ascending `seq` order **before** any live ball arrives, with per-socket queueing and deduplication.
- **M4 · Predictions & Live Leaderboard**: Before each over starts, fans predict `0-5`, `6-10`, or `11+` runs. Enforces one prediction per fan per `(match, cycle, innings, over)` via SQLite `UNIQUE` constraint (`409` on duplicate or after the over starts). Automatically scored on over completion: **10 pts** exact, **3 pts** adjacent bucket, **0 pts** opposite.
- **M5 · Fan Chat**: Realtime WebSocket chat per match, **5 messages / 10s** sliding-window rate limit (`429` + `Retry-After`), and AI moderation blocking abuse/spam (`422`).
- **M6 · Grounded AI**:
  - **(a)** One line of AI commentary per ball, generated **asynchronously** after ball broadcast so the live feed is never blocked.
  - **(b)** **Ask the Match** answers strictly from computed stored match data, refuses unanswerable/out-of-scope questions (weather, future winner, personal life), and runs a post-generation **numeric grounding guardrail** to prevent hallucinated stats.
- **M7 · Product Quality**: Mobile-first dark stadium UI, bottom nav on mobile / 2-column sticky rail on desktop, loading/empty/error states, ARIA live regions, keyboard Escape/Enter navigation, and `tabular-nums` for flicker-free live scores.

### Good-to-Have & Bonus
- **G1 · Multi-Instance Scaling with Redis Pub/Sub**: Set `REDIS_URL` (or run `docker compose up --build`) to run **2 Node.js instances** behind nginx with shared Redis pub/sub fan-out and Redis-backed chat rate limiting.
- **G2 · AI Innings Summary**: Automatically generates and broadcasts 3 grounded highlights when an innings ends.
- **Bonus · PWA + Offline Scorecard**: `manifest.webmanifest`, service worker (`sw.js`), and `localStorage` scorecard caching keep the last saved scorecard visible offline and automatically catch up via `?since=<seq>` on reconnect.
- **Bonus · Wicket Push Notifications**: Opt-in browser Web Notifications + subtle Web Audio stadium chime on wickets.
- **Bonus · Voice "Ask the Match"**: Built-in Web Speech API mic input + optional read-aloud (`speechSynthesis`).

---

## 🏗️ Architecture

```
Web Client (React + Vite + Tailwind + PWA)
   │  REST (/api/*)            WebSocket (/ws?matchId=demo&since=<seq>)
   ▼                                    ▼
Express API + Auth + Rate Limiter    WebSocket Hub (lossless replay queue)
   │                                    ▲
   ├── Match Service + Simulator ───────┼── Pub/Sub Bus (In-Memory OR Redis G1)
   ├── SQLite (WAL) Persistent Store    │
   └── AI Service (Gemini / Groq / OpenRouter / OpenAI + Grounded Fallback)
```

### Always-Live Looping Demo Match
The built-in simulator drives match `id: "demo"` (**IND vs AUS**) every **2.5 seconds**, looping forever after a brief result pause. When a new cycle begins, **`seq` continues increasing monotonically** so reconnecting clients with `since=<seq>` never see sequence numbers go backwards.

---

## 🚀 Quick Start

```bash
# 1. Install server & client dependencies
npm run install:all

# 2. Configure environment (optional — works fully out-of-the-box with grounded AI fallback)
cp .env.example .env

# 3. Build the React PWA frontend
npm run build

# 4. Start the unified API + WebSocket + SPA server on http://localhost:3000
npm start
```

### Admin Account Configuration

The admin account is provisioned using server-side environment variables.

- `ADMIN_EMAIL` – Admin account email address.
- `ADMIN_PASSWORD` – Strong, unique admin password.

For production deployments, configure these values securely in the hosting platform.

Never commit actual admin credentials or passwords to GitHub.

Public signups are assigned the fan role by default. Administrative privileges are enforced by the backend.

### Multi-Instance Demo with Redis Pub/Sub (G1)
```bash
docker compose up --build
```
Serves `http://localhost:3000` load-balanced across `app1` and `app2` with Redis pub/sub synchronization.

### Tests
```bash
# Unit + AI guardrail + full API & WS contract tests
npm test

# 50-concurrent-client WebSocket fan-out (<1s SLA) + reconnect replay test
npm run test:load
```

---
## ✅ Feature Status

| Feature | Status |
|---|---|
| Authentication and roles | Implemented |
| Live scoreboard and ball feed | Implemented |
| WebSocket replay | Implemented and locally tested |
| Predictions and leaderboard | Implemented |
| Fan chat and rate limiting | Implemented |
| Grounded Ask the Match | Implemented |
| AI commentary | Deterministic fallback active in current deployment |
| External LLM integration | Provider configuration supported |
| Redis multi-instance scaling | Supported in Docker Compose |
| PWA and offline scorecard | Implemented |

The deployed Railway instance currently uses in-memory Pub/Sub. Redis multi-instance production fan-out has not yet been verified.

## 📡 API & WebSocket Contract

| Endpoint | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (role always `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/auth/me` | Bearer | Current user profile |
| `GET /api/matches` | Public | Match list including `demo` with live scorecards |
| `GET /api/matches/:id` | Public | Match details, full scorecard, innings summaries |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq`, ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | JSON frames; balls have `{ "type": "ball", "seq": <int>, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket: "0-5" \| "6-10" \| "11+" }` |
| `GET /api/matches/:id/predictions` | Bearer | Current fan's predictions |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked prediction leaderboard |
| `GET /api/matches/:id/chat` | Public | Recent fan chat messages |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` (rate limit: 5/10s → `429`; moderation abuse → `422`) |
| `POST /api/matches/:id/ask` | Public/Bearer | `{ question }` → `{ answer, grounded, refused }` |
| `POST /api/matches/:id/simulate` | **Admin only** | Trigger 1+ deliveries or override delivery (`401`/`403` otherwise) |

---

## 🎤 Walkthrough Discussion Notes

### 1. How a reconnecting fan gets missed balls (zero gaps, zero duplicates)
Each ball is committed to SQLite with an atomic per-match monotonic `seq` before broadcasting. On reconnect, the client opens `/ws?matchId=<id>&since=<lastSeq>`. The hub places the socket in `replaying` state, buffers any concurrent live events in a per-socket `liveQueue`, queries `balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`, streams every missed ball while advancing `lastSentSeq`, then drains `liveQueue` skipping any ball with `seq <= lastSentSeq`, sends a `sync` scorecard snapshot, and flips the socket to `live`. Even if a ball lands mid-replay, ordering is strict and deduplicated.

### 2. How we stop the AI from inventing stats
1. **Single deterministic source of truth**: Every run, wicket, legal ball, SR, economy, extra, and partnership is computed in `cricketEngine.js` directly from stored `balls` rows.
2. **Pre-LLM scope guardrail**: Questions outside stored match data (weather, future winner, personal info, career records) are refused immediately before any LLM call.
3. **Structured fact-sheet grounding**: When an LLM key is configured, it receives only the verified JSON fact sheet with strict system rules forbidding estimates or outside numbers.
4. **Post-generation numeric verification**: `verifyGroundedNumbers()` parses every numeric token from the LLM's output and verifies it exists in the fact sheet. Any hallucinated/unverified number rejects the LLM response and falls back to the exact deterministic DB answer.

### 3. What breaks first at 100,000 concurrent fans (and how to fix it)
1. **SQLite single-writer lock & on-read full-cycle recomputation** (`getCycleBalls`): Migrate to **PostgreSQL** with read replicas + maintain materialized running scorecard snapshots in **Redis** keyed by `(matchId, seq)` so reconnects don't scan full ball histories.
2. **Single-node WebSocket fan-out CPU & JSON serialization**: Right now each event is serialized per room, and 100k sockets on one Node process hits event-loop/FD limits. Shard across ~20–40 stateless WS gateway nodes (or edge/uWebSockets/Go/Rust gateways) subscribed to **Redis Pub/Sub / Kafka / NATS**, serialize the JSON frame **once per node**, and use tiered fan-out (pubsub relays) + backpressure dropping on slow mobile clients (relying on `?since=<seq>` catch-up).
3. **REST thundering herd on reconnect / page load**: Put a **CDN** (`Cache-Control: s-maxage=1`) in front of `GET /api/matches`, `GET /api/matches/:id/leaderboard`, and replay chunks (`GET /balls?since=<seq>`), and add jittered exponential backoff on WebSocket reconnects.
4. **LLM API rate limits / cost**: Cache identical **Ask the Match** questions per `(matchId, lastSeq)` and generate ball commentary once centrally per delivery (never per fan!).
## 🤖 AI Usage Log

AI assistance was used during development for debugging,
code review, documentation improvement and architecture discussion.

The application includes grounded AI functionality with
scope validation and numeric verification.

The current deployed version uses a deterministic grounded
fallback because an external LLM provider is not configured.

All implementation decisions, testing and final code
verification were reviewed by the project developer.
