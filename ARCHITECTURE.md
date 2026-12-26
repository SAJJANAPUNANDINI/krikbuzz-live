@'
# Krikbuzz Live – System Architecture

## 1. System Overview

Krikbuzz Live is a mobile-first real-time cricket match centre built using React, Node.js, Express, SQLite, WebSockets and Redis Pub/Sub.

The application provides live scores, ball-by-ball updates, predictions, a leaderboard, fan chat, AI commentary and Ask the Match.

## 2. High-Level Architecture

```mermaid
flowchart TD
    A[React Web Client / PWA] -->|REST API| B[Nginx Load Balancer]
    A -->|WebSocket| B
    B --> C[App Instance 1]
    B --> D[App Instance 2]
    C --> E[Redis Pub/Sub]
    D --> E
    C --> F[SQLite Database]
    D --> F
    C --> G[Match Simulator]
    G --> H[Cricket Engine]
    H --> F
    H --> E
    C --> I[AI Service]
    D --> I