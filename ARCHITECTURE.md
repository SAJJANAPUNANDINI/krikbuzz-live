# Krikbuzz Live – System Architecture

## 1. Overview

Krikbuzz Live is a mobile-first real-time cricket match centre built using React, Node.js, Express, SQLite, WebSockets and Redis Pub/Sub.

It provides live scores, ball-by-ball updates, predictions, leaderboard, fan chat, AI commentary and Ask the Match.


## 2. High-Level Architecture

```mermaid
flowchart TD
    A[React Web Client] --> B[Nginx Load Balancer]
    B --> C[Node App Instance 1]
    B --> D[Node App Instance 2]
    C --> E[Redis Pub/Sub]
    D --> E
    C --> F[SQLite Database]
    D --> F
    C --> G[Match Simulator]
    G --> H[Cricket Engine]
    H --> F
    H --> E
    C --> I[AI Service]
```

## 3. Technology Stack


- Frontend: React, TypeScript, Vite.
- Backend: Node.js and Express.
- Real-time communication: WebSockets.
- Database: SQLite with WAL mode.
- Messaging: Redis Pub/Sub.
- Load balancing: Nginx.
- Deployment: Docker and Docker Compose.
- AI: Configurable AI providers with deterministic grounded fallback.

## 4. Main Components

### Web Client
Displays live scoreboard, ball feed, predictions, leaderboard, chat, Ask the Match and full scorecard.

### API and Authentication
Handles signup, login, JWT authentication, roles, matches, predictions and chat.

### Cricket Engine and Simulator
Generates demo match deliveries, calculates cricket statistics and assigns increasing sequence numbers.

### WebSocket Hub
Distributes ball events and replays missed deliveries to reconnecting clients in sequence order.

### Redis Pub/Sub
Distributes match events between application instances.

### Persistent Storage
SQLite stores user details, deliveries, predictions, chat messages and innings summaries.


### Database Data Model

The application uses SQLite with WAL mode for persistent storage.

The main database tables are:

1. **users** – Stores user ID, email, name, password hash, role and creation timestamp.
2. **matches** – Stores match details, teams, venue, format, status, current cycle and last sequence number.
3. **balls** – Stores every delivery, including sequence number, innings, over, batter, bowler, runs, extras, wickets and commentary.
4. **predictions** – Stores user predictions, innings, over, selected bucket, actual runs and awarded points.
5. **chat_messages** – Stores match chat messages, user information, message text and timestamp.
6. **innings_summaries** – Stores AI-generated innings summaries and three highlights.

#### Entity Relationship Diagram

```mermaid
erDiagram
    MATCHES ||--o{ BALLS : contains
    MATCHES ||--o{ PREDICTIONS : receives
    USERS ||--o{ PREDICTIONS : submits
    MATCHES ||--o{ CHAT_MESSAGES : contains
    MATCHES ||--o{ INNINGS_SUMMARIES : produces
```

#### Data Integrity

- Every ball has a unique sequence number within its match.
- Predictions enforce one entry per user, match cycle, innings and over.
- Foreign keys connect balls and predictions to their matches.
- Predictions are linked to users.
- SQLite transactions maintain consistent score updates.
- Passwords are stored as secure hashes rather than plaintext.


### AI Service
Supports asynchronous commentary, grounded match questions, chat moderation and innings summaries.

## 5. Important Data Flows

- Live Ball: Simulator → Cricket Engine → SQLite → Pub/Sub → WebSocket → Frontend.
- Reconnection: Client sends its last sequence number; server replays missed balls in ascending order.
- Ask the Match: Question → Scope validation → Stored match facts → Answer generation → Numeric grounding validation.

## 6. Security

- Scrypt password hashing with random salts.
- JWT bearer authentication.
- Server-side role enforcement.
- Chat rate limiting.
- AI moderation and grounded-answer validation.

## 7. Testing

- 11 automated tests passed.
- Frontend production build passed.
- Local 50-client WebSocket load test passed.
- Reconnect replay test passed.
- Docker, Redis and Nginx connectivity checked locally.

Cross-instance live WebSocket delivery and 100,000 concurrent users have not been independently load-tested.

## 8. Scalability and Trade-offs

SQLite single-writer throughput and WebSocket gateway capacity are potential bottlenecks at very high concurrency.

Future improvements include PostgreSQL, Redis-backed scorecard snapshots, horizontally scaled WebSocket gateways, event streaming and CDN caching.