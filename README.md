# Real-Time Collaborative Kanban Board (NestJS + TypeORM + Next.js + Socket.IO + Redis)

A production-level, full-stack real-time collaborative Kanban board application similar to Trello or Jira, built with **NestJS**, **TypeORM**, **PostgreSQL 16**, **Redis 7**, **Socket.IO**, **Next.js 14 (App Router)**, **TanStack Query v5**, and **dnd-kit**.

---

## 🌟 Key Features

- **Live Multi-User Collaboration**:
  - Live task creation, updates, and deletion.
  - Sub-millisecond drag-and-drop movements synced across authorized users via WebSockets.
  - Cross-instance broadcast scaling using the `@socket.io/redis-adapter`.
- **Fractional Indexing (\(O(1)\) Reordering)**:
  - Drag-and-drop operations compute floating-point midpoint positions without rewriting entire column indices.
  - Automated column rebalancing triggered when the distance between tasks falls below \(10^{-6}\).
- **Optimistic Concurrency Control (OCC)**:
  - Database entities use TypeORM's `@VersionColumn()`.
  - Conflicting drops or simultaneous updates return `409 Conflict`, triggering automated client-side rollback and notification.
- **Real-Time Presence & Typing Indicators**:
  - Redis TTL presence tracking showing active viewers on each board.
  - Real-time typing indicators in task discussions.
- **Enterprise RBAC & Security**:
  - Role-based permissions (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`).
  - Dual-token JWT authentication (15m Access Token + 7d Refresh Token) with httpOnly cookies & Bearer header support.
  - Protected REST endpoints and authenticated Socket.IO handshakes.
- **Modern Next.js UI System**:
  - Accessible drag-and-drop using `@dnd-kit/core` and `@dnd-kit/sortable`.
  - Server-state caching and reconciliation with TanStack Query.
  - Real-time notification bell with socket listeners.
  - Rich task modal with comments thread and tag management.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | NestJS 10, TypeORM, TypeScript, PostgreSQL 16, Redis 7, Socket.IO 4, `@socket.io/redis-adapter`, Passport JWT, bcrypt, class-validator, Swagger OpenAPI |
| **Frontend** | Next.js 14 (App Router), React 18, TanStack Query v5, Socket.IO Client, Tailwind CSS, `@dnd-kit`, Lucide Icons, Axios, date-fns |
| **Infrastructure** | Docker, Docker Compose, PostgreSQL 16-alpine, Redis 7-alpine |

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** v20+ or v24+
- **Docker** and **Docker Compose**

### 1. Clone & Configure Environment
```bash
# Clone the repository
git clone <repo-url>
cd kanban

# Copy environment template
cp .env.example .env
```

### 2. Start PostgreSQL & Redis Containers
```bash
docker compose up -d postgres redis
```
Verify container health:
```bash
docker ps
```
Both `kanban_postgres` (port `5433:5432`) and `kanban_redis` (port `6379:6379`) will be healthy.

### 3. Seed the Database
Run the TypeORM seed runner to automatically synchronize tables and populate demo users, workspaces, boards, columns, and tasks:
```bash
cd backend
npm run seed
```

#### Demo Credentials:
| Persona | Email | Password | Role |
| :--- | :--- | :--- | :--- |
| **Alice Johnson** | `alice@kanban.dev` | `Password123!` | Lead Architect / Workspace Owner |
| **Bob Smith** | `bob@kanban.dev` | `Password123!` | Senior Engineer / Admin |
| **Charlie Brown** | `charlie@kanban.dev` | `Password123!` | Product Designer / Member |

*Tip: The login page includes 1-click login buttons for all three personas.*

---

## 💻 Development Mode

### Start the NestJS Backend
```bash
cd backend
npm run start:dev
```
- API Base: `http://localhost:4000/api/v1`
- Swagger OpenAPI Docs: `http://localhost:4000/api/docs`
- Health Probe: `http://localhost:4000/health`

### Start the Next.js Frontend
In a separate terminal:
```bash
cd frontend
npm run dev
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🧪 Testing

The backend includes a test suite covering health checks, JWT auth flows, workspace/board operations, fractional indexing midpoint calculation, and optimistic concurrency control (OCC).

Run the end-to-end integration tests:
```bash
cd backend
npm run test:e2e
```

---

## 📁 Project Architecture

```text
kanban/
├── backend/
│   ├── src/
│   │   ├── config/              # Typed environment configuration
│   │   ├── database/            # TypeORM DataSource & seeders
│   │   ├── common/              # Decorators, filters, guards, interceptors, fractional indexing math
│   │   ├── redis/               # Redis client service & RedisIoAdapter
│   │   ├── websocket/           # BoardGateway & Redis presence service
│   │   ├── auth/                # JWT strategies, guards, login, register, token refresh
│   │   ├── users/               # User entities, service & controller
│   │   ├── workspaces/          # Workspace management & membership RBAC
│   │   ├── boards/              # Kanban board entities, service & controller
│   │   ├── columns/             # Column CRUD & fractional reordering
│   │   ├── tasks/               # Task movement, OCC versioning, assignments, labels
│   │   ├── comments/            # Task comments thread
│   │   ├── labels/              # Board and workspace labels
│   │   ├── activity-logs/       # Audit trail for board actions
│   │   ├── notifications/       # Live user notifications
│   │   └── health/              # Terminus probes (Postgres & Redis)
│   ├── test/                    # Jest + Supertest e2e test suites
│   └── Dockerfile               # Multi-stage production build
├── frontend/
│   ├── src/
│   │   ├── app/                 # Next.js App Router (Landing, Login, Register, Workspaces, Boards)
│   │   ├── components/kanban/   # dnd-kit KanbanBoard, Column, Card, Modals, Presence, Filters
│   │   ├── components/layout/   # Header, Sidebar, NotificationBell
│   │   ├── hooks/               # useBoardPresence, useKanbanSync
│   │   ├── lib/                 # api-client (Axios with auto-refresh), socket.io, query-client
│   │   ├── providers/           # QueryProvider, AuthProvider, SocketProvider
│   │   └── types/               # TypeScript models & WebSocket contracts
│   └── Dockerfile               # Multi-stage production build
├── docker-compose.yml           # PostgreSQL 16 + Redis 7 + Backend + Frontend
└── README.md
```

---

## 📄 License

UNLICENSED — Built for enterprise real-time collaboration.
