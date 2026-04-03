# Wireflow — Configuration & Use Case Guide

Complete reference of every feature, how to configure it, and real-world use cases.

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Connections](#1-connections)
3. [API Targets](#2-api-targets)
4. [Capture](#3-capture)
5. [Dashboard](#4-dashboard)
6. [API Tester](#5-api-tester)
7. [Health Monitor](#6-health-monitor)
8. [MCP Explorer](#7-mcp-explorer)
9. [Sessions](#8-sessions)
10. [Settings](#9-settings)
11. [Process Log Viewer](#10-process-log-viewer)
12. [Example: Microservices](#11-example-microservices)
13. [Example: MCP Demo Server](#12-example-mcp-demo-server)
14. [Use Case Scenarios](#use-case-scenarios)

---

## Quick Start

```bash
# Install
npm install --legacy-peer-deps
npx electron-rebuild -f -w better-sqlite3

# Run
npm run dev

# Optional: run example microservices
bash examples/microservices/start.sh

# Optional: run MCP demo server
bash examples/mcp-demo-server/start.sh
```

---

## 1. Connections

**Purpose:** Configure machines (local or remote via SSH) from which to capture HTTP traffic.

### How to configure

1. Go to **Connections** in sidebar
2. Click **Add Connection**
3. Choose type:

| Field | Local | SSH |
|-------|-------|-----|
| Name | Any friendly name | Any friendly name |
| Type | `local` | `ssh` |
| Host | — | IP or hostname (e.g. `192.168.1.100`) |
| Port | — | SSH port (default `22`) |
| Username | — | SSH user (e.g. `root`, `ubuntu`) |
| Auth Method | — | `password`, `key` (`~/.ssh/id_rsa`), or `agent` |

4. Click **Test Connection** to verify connectivity
5. The app auto-detects the remote OS (macOS/Linux)

### Use cases

- **Local development**: Add a local connection to capture traffic on your machine
- **Remote debugging**: SSH into a production or staging server and capture traffic without installing agents
- **Multi-machine monitoring**: Add several connections to monitor multiple servers simultaneously

---

## 2. API Targets

**Purpose:** Define URL patterns to filter which HTTP traffic to capture. Without targets, all traffic is captured.

### How to configure

1. Go to **API Targets** in sidebar
2. Click **Add Target**
3. Set pattern and description:

| Pattern Example | Matches |
|-----------------|---------|
| `localhost:9089` | All traffic to port 9089 |
| `*.api.example.com` | All subdomains of api.example.com |
| `192.168.1.100:8080` | Specific remote IP and port |

4. Toggle **enable/disable** per target without deleting
5. Click **Test** to jump to the API Tester page

### Use cases

- **Reduce noise**: Only capture traffic to your specific APIs, ignore system traffic
- **Environment separation**: Separate targets for dev, staging, production
- **Multi-API monitoring**: Add multiple targets to monitor several APIs at once

---

## 3. Capture

**Purpose:** The main traffic sniffing page. Captures HTTP requests/responses in real-time using `tcpdump`.

### How to configure

1. Go to **Capture** in sidebar
2. Select one or more machines (checkboxes in toolbar)
3. Click **Start** — on macOS you'll be prompted for admin password
4. HTTP traffic appears in real-time

### Features & views

| View | What it shows |
|------|---------------|
| **Table** | Classic list with virtual scrolling (handles 10,000+ requests) |
| **Timeline** | Waterfall view with duration bars |
| **Stats** | Per-endpoint statistics: count, avg/p95 latency, error rate |
| **Chains** | Request chain tracing — API-A → API-B → API-C |
| **Txns** | Groups requests by correlation ID (`X-Request-ID`, `X-Correlation-ID`, `traceparent`) |
| **MCP** | Filters and shows only MCP protocol traffic (JSON-RPC tool calls, resources, etc.) |

### Filtering

- **Method filter**: GET, POST, PUT, DELETE, etc.
- **Status filter**: 2xx, 3xx, 4xx, 5xx
- **Search**: Text or regex across URLs, headers, bodies
- **Bookmarks**: Show only starred requests
- **Saved filters**: Save filter combinations for quick reuse

### Request detail panel

When you click a request, the detail panel shows:

- Method + status code badge
- **Source Process**: Name, PID, with **Inspect** button (full process info) and **Logs** button (fetch last 100 lines)
- **General info**: Source/dest IP:port, protocol
- **Query params**, **Request headers**, **Request body** (JSON tree viewer)
- **Response headers**, **Response body** (JSON tree viewer)
- **Replay result** (if you replayed the request)
- **Error Logs**: When a request returns 4xx/5xx and has a source process, automatically fetches the process logs

### Actions

| Action | How |
|--------|-----|
| Copy as cURL | Click copy icon in detail panel |
| Replay request | Click play icon — re-sends and shows new response |
| Generate Jest test | Click test icon — copies ready-to-run test |
| Bookmark | Press `B` or click star |
| Add notes | Click note icon in detail panel |
| Diff 2 requests | Select 2 requests, click "Diff" |
| Flow script | Select multiple requests, click "Flow Script" — generates chained bash script |
| Save session | Click **Save** in toolbar |
| Clear | Click **Clear** to remove all captured data |

### Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/Cmd + K` | Focus search |
| `Arrow Up/Down` | Navigate requests |
| `B` | Toggle bookmark |
| `Ctrl/Cmd + S` | Save session |
| `Escape` | Close panel / clear search |

### Notification controls (sidebar footer)

| Icon | What it does |
|------|--------------|
| Bell / BellOff | Enable/disable toast notifications for HTTP errors |
| Volume / Mute | Enable/disable error beep sound |
| Sun / Moon | Toggle light/dark theme |

### Use cases

- **Debug an API error**: Capture traffic, find the failing request, inspect headers/body, check process logs
- **Trace inter-service calls**: Use Txns view to follow a request across microservices via correlation IDs
- **Performance profiling**: Use Stats view to find slow endpoints, sort by p95 latency
- **Reproduce issues**: Use Replay to re-send a failing request and verify the fix
- **Generate tests**: Capture real traffic and auto-generate Jest tests or cURL scripts

---

## 4. Dashboard

**Purpose:** Real-time overview of all captured traffic with charts, anomalies, and health insights.

### What it shows (all expandable to fullscreen)

| Section | Description |
|---------|-------------|
| **Requests/Second** | Line chart over last 60 seconds |
| **Status Codes** | Pie chart of 2xx/3xx/4xx/5xx distribution |
| **Top Endpoints** | Bar chart of most-called paths |
| **Recent Requests** | Last 10 requests with method, URL, status, duration |
| **Request Flow** | SVG diagram of process → API connections |
| **Anomalies** | Real-time alerts: latency spikes (>2.5x avg), error bursts, new errors, slow endpoints |
| **Endpoint Health** | Health score 0-100 per endpoint (green ≥80, yellow ≥50, red <50) with sparklines |
| **Error Patterns** | Temporal analysis, cascade detection, source-based errors |
| **Rate Limits** | Tracks `X-RateLimit-*` headers, predicts budget exhaustion |
| **Payload Analysis** | Response size analysis with optimization hints |
| **Service Dependencies** | Interactive graph with "simulate failure" feature |

### Use cases

- **Monitor at a glance**: See overall system health without digging into individual requests
- **Spot anomalies**: Get alerted when an endpoint starts failing or slowing down
- **Capacity planning**: Monitor rate limits and predict when you'll be throttled
- **Impact analysis**: Click a service in the dependency graph to see what breaks if it goes down

---

## 5. API Tester

**Purpose:** Send HTTP requests manually, like a built-in Postman. Features collections, environment variables, auth, and autocomplete from captured traffic.

### How to configure

1. Go to **API Tester** in sidebar
2. Select HTTP method (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS)
3. Enter URL (supports `{{VARIABLES}}`)
4. Configure tabs:

| Tab | What |
|-----|------|
| **Params** | Query parameters with enable/disable checkboxes |
| **Headers** | Request headers with enable/disable checkboxes |
| **Body** | Request body (visible for POST/PUT/PATCH) |
| **Auth** | None, Bearer Token, Basic Auth, or API Key |

5. Click **Send** or press **Enter**

### Environment variables

1. Click the `{x}` icon in the collections sidebar
2. Add variables like:

| Key | Value |
|-----|-------|
| `BASE_URL` | `http://localhost:9089` |
| `TOKEN` | `eyJhbG...` |
| `API_KEY` | `sk-12345` |

3. Use in URLs, headers, body as: `{{BASE_URL}}/api/v2/users`

### Collections

- Click **Save** to save a request with a name
- Saved requests appear in the left sidebar
- Click to load, hover X to delete
- **Export** button copies entire collection as JSON

### Autocomplete

As you type in the URL field, suggestions appear from 3 sources:

| Source | Badge color | Origin |
|--------|------------|--------|
| **Captured** | Blue | URLs from tcpdump traffic sniffing |
| **History** | Gray | URLs you previously sent from API Tester |
| **Saved** | Green | URLs from your saved collections |

Navigate with arrow keys, press Enter to select.

### Response

- Status badge (colored by code), duration, body size
- **Body tab**: JSON tree viewer (collapsible, click-to-copy)
- **Headers tab**: Table with all response headers
- **Cookies tab**: Parsed `Set-Cookie` headers

### Use cases

- **Quick API testing**: Test endpoints without leaving Wireflow
- **Multi-environment**: Switch between dev/staging/prod using env variables
- **Auth workflows**: Configure Bearer/Basic auth once, reuse across requests
- **Team sharing**: Export collections as JSON for teammates
- **Smart suggestions**: Autocomplete from real captured traffic

---

## 6. Health Monitor

**Purpose:** Continuously check API endpoint availability and track uptime/response times over time. Data persists in SQLite.

### How to configure

1. Go to **Health Monitor** in sidebar
2. Click **Add Target**:

| Field | Description | Default |
|-------|-------------|---------|
| Name | Friendly name | — |
| URL | Full endpoint URL | — |
| Method | GET or HEAD | GET |
| Expected Status | HTTP status to consider "up" | 200 |
| Timeout | Max wait in ms | 5000 |

3. Select check interval (dropdown): `10s`, `15s`, `30s`, `1m`, `2m`, `5m`, `10m`
4. Click **Start** to begin monitoring

### What it shows

| Element | Description |
|---------|-------------|
| **Status indicator** | Green (up), Yellow (degraded), Red (down), Gray (unknown) |
| **Uptime %** | Percentage of successful checks (green ≥99%, yellow ≥95%, red <95%) |
| **Avg Response Time** | Average across all checks |
| **Uptime bar** | GitHub-style bar — last 60 checks as colored blocks. Hover for details |
| **Sparkline** | Response time trend (last 30 checks) |
| **Detail panel** | Status distribution bar, response time chart, downtime incidents |

### Degraded vs Down

- **Up**: Response matches expected status and time < 80% of timeout
- **Degraded**: Status OK but response time > 80% of timeout, or status 2xx/3xx but not expected
- **Down**: Connection error, timeout, or unexpected status code (4xx/5xx)

### Data persistence

- Health results stored in SQLite (`health_results` table)
- Auto-cleanup of results older than 7 days
- Survives app restarts

### Also configurable in Settings

Go to **Settings** → **Health Monitor** section to toggle monitoring on/off and set the interval globally.

### Use cases

- **SLA monitoring**: Track uptime percentage of critical APIs
- **Post-deploy verification**: Add health check after deploy, verify no regressions
- **Multi-service monitoring**: Monitor all microservices from one dashboard
- **Incident detection**: Get visual alerts when a service goes down or degrades

---

## 7. MCP Explorer

**Purpose:** Connect to MCP (Model Context Protocol) servers, explore their capabilities, and execute tools/resources/prompts interactively. Also exposes Wireflow's data as an MCP server for AI assistants.

### Feature A: Wireflow as MCP Server

Wireflow itself can act as an MCP server, exposing captured HTTP data to AI tools like Claude Desktop.

#### How to configure

1. Go to **MCP Explorer** in sidebar
2. In the top section, click **Start** to launch the Wireflow MCP server
3. Server runs on `http://localhost:9100/mcp`
4. Copy the URL and configure in your AI tool:

**Claude Desktop** (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "wireflow": {
      "url": "http://localhost:9100/mcp"
    }
  }
}
```

#### Tools exposed to AI

| Tool | Description | Parameters |
|------|-------------|------------|
| `search_requests` | Search captured HTTP traffic | `method?`, `status?`, `pathLike?`, `limit?` |
| `get_request_detail` | Get full exchange by ID | `id` |
| `get_error_summary` | Error count by status category | — |
| `get_slow_requests` | Slowest requests | `limit?` |
| `get_health_status` | Health monitor summaries | — |
| `replay_request` | Re-send an HTTP request | `method`, `url`, `headers?`, `body?` |

#### Resources exposed

| URI | Content |
|-----|---------|
| `wireflow://sessions` | List of all saved sessions |
| `wireflow://session/{id}` | Exchanges of a specific session |

#### Prompts

| Prompt | What it does |
|--------|-------------|
| `analyze_errors` | Feeds recent HTTP errors to AI for pattern analysis |
| `debug_endpoint` | Feeds endpoint traffic to AI for debugging help |

#### Use cases

- Ask Claude: *"Show me all 500 errors from the last hour"*
- Ask Claude: *"Analyze the error patterns on /api/users"*
- Ask Claude: *"Replay the last failed request and tell me what changed"*

### Feature B: Connect to External MCP Servers

#### How to configure

1. Click **Add Server** in the MCP Explorer sidebar
2. Configure:

| Field | HTTP Transport | stdio Transport |
|-------|---------------|-----------------|
| Name | Any friendly name | Any friendly name |
| Transport | HTTP | stdio |
| URL | `http://localhost:9200/mcp` | — |
| Command | — | `npx @modelcontextprotocol/server-filesystem` |
| Arguments | — | `/path/to/directory` |

3. Click **Connect**
4. Browse 3 tabs:

| Tab | What you see |
|-----|-------------|
| **Tools** | List of tools with description, input schema rendered as form, **Execute** button, JSON result |
| **Resources** | List of resources (URI, MIME type), **Read** button, content preview |
| **Prompts** | List of prompts with argument forms, **Get Prompt** button |

### Feature C: Sniff MCP Traffic

When capturing HTTP traffic, the **MCP** tab in the Capture page automatically detects MCP protocol exchanges by:

- Header: `mcp-protocol-version`
- Header: `mcp-session-id`
- Body: JSON-RPC methods starting with `tools/`, `resources/`, `prompts/`, `initialize`

Each MCP exchange is color-coded:

| Color | Type |
|-------|------|
| Gray | `initialize` (handshake) |
| Blue | `tools/list`, `tools/call` |
| Green | `resources/list`, `resources/read` |
| Purple | `prompts/list`, `prompts/get` |
| Yellow | `notifications/*` |

#### Use cases

- **Debug MCP integrations**: See exactly what tools are being called and what responses come back
- **Monitor MCP performance**: Track response times of MCP tool calls
- **Audit AI actions**: See what an AI assistant is doing via MCP

---

## 8. Sessions

**Purpose:** Save, export, compare, and generate artifacts from captured traffic.

### How to use

1. Capture traffic on the Capture page
2. Click **Save** → name your session
3. Go to **Sessions** in sidebar to see all saved sessions

### Export formats

| Button | Output |
|--------|--------|
| **JSON** | Raw exchange data (clipboard) |
| **HAR** | HTTP Archive format (clipboard) |
| **Postman** | Importable Postman collection (clipboard) |
| **Mock Server** | Express.js server with all routes + `package.json` (clipboard) |
| **API Docs** | Markdown or OpenAPI YAML documentation (clipboard) |

### Session comparison

1. Select 2 sessions using checkboxes
2. Click **Compare**
3. See side-by-side:
   - Latency changes per endpoint (improved / regressed / stable)
   - Error rate changes
   - New/removed endpoints

### Use cases

- **Documentation**: Generate API docs from real traffic — always up to date
- **Mock servers**: Create a standalone mock server for frontend development
- **Postman import**: Share collections with QA team
- **Regression testing**: Compare sessions before/after a deploy to catch performance regressions
- **Incident archival**: Save session during an incident for post-mortem analysis

---

## 9. Settings

**Purpose:** Global app preferences.

| Setting | Options | Default |
|---------|---------|---------|
| **Theme** | Light, Dark, System | Dark |
| **Health Monitor Enabled** | On / Off | Off |
| **Health Check Interval** | 10s, 15s, 30s, 1m, 2m, 5m, 10m | 30s |

---

## 10. Process Log Viewer

**Purpose:** When a captured request has an identified source process, fetch and display the last 100 lines of that process's logs.

### How it works

1. Capture traffic with process identification enabled
2. Click a request that has a **Source Process** (shows PID and process name)
3. Click the **Logs** button next to the PID
4. The app detects the process runtime and fetches logs accordingly:

| Runtime | Detection | Log source |
|---------|-----------|------------|
| **Docker** | `/proc/PID/cgroup` contains `docker` | `docker logs --tail 100 <container>` |
| **PM2** | PM2 env vars or parent process | `pm2 logs <name>` or `~/.pm2/logs/` |
| **systemd** | cgroup `.service` match | `journalctl -u <service> -n 100` |
| **launchd** | macOS `launchctl` | `log show --predicate 'process == "name"'` |
| **Plain** | Fallback | Searches `.log` files in working directory, `/proc/PID/fd/1` (stdout), system logs |

### When errors occur

When a request returns **4xx or 5xx** and has an identified source process, the **Error Logs** section appears automatically in the detail panel and fetches logs without clicking.

### Log display

- Lines with `error`, `exception`, `fatal`, `crash` highlighted in **red**
- Lines with `warn`, `warning` highlighted in **yellow**
- Line numbers on the left
- Copy to clipboard button
- Truncation notice if >100 lines

### Use cases

- **Debug 500 errors**: See the actual exception/stack trace from the process that caused the error
- **Correlate timing**: Cross-reference request timestamp with application log timestamps
- **Container debugging**: Fetch Docker container logs without docker CLI
- **PM2 apps**: Check PM2 process logs directly from the request context

---

## 11. Example: Microservices

**Purpose:** 3 demo microservices + traffic generator for testing all Wireflow features.

### Architecture

```
Traffic Generator → Gateway (:9089) → User Service (:9090)
                                   → Order Service (:9091) → User Service (:9090)
```

### Start

```bash
cd examples/microservices
bash start.sh
# Or: npm install && node start-all.js
```

### Services

| Service | Port | Features |
|---------|------|----------|
| **Gateway** | 9089 | Reverse proxy, correlation IDs, rate limiting (300/min), health aggregation |
| **User Service** | 9090 | CRUD users, 8% random failures, variable latency (15% slow: 800-2800ms), failure mode toggle |
| **Order Service** | 9091 | CRUD orders, calls user-service for validation, tighter rate limit (50/min) |
| **Traffic Generator** | — | Cyclic: low (2min) → ramp (2min) → high (3min) → burst+errors (1min) → repeat |

### What to observe in Wireflow

1. **Capture** → Start local capture → See requests flowing in real-time
2. **Txns tab** → See correlated requests grouped by `X-Correlation-ID`
3. **Chains tab** → See Gateway → User Service → Order Service chains
4. **Dashboard** → RPS chart follows traffic generator phases
5. **Dashboard → Anomalies** → Alerts during burst phase (error spikes)
6. **Dashboard → Rate Limits** → Order Service hits 50/min limit
7. **Dashboard → Dependencies** → See Gateway depends on both services
8. **Stats tab** → Compare latency of `/users` vs `/orders`
9. **Error patterns** → Errors cluster during burst phase

### Use cases

- **Full E2E demo**: Show all Wireflow features with realistic traffic
- **Performance testing**: Analyze behavior under different load phases
- **Error analysis**: Observe cascading failures when user-service enters failure mode
- **Training**: Teach team members how to use Wireflow

---

## 12. Example: MCP Demo Server

**Purpose:** Standalone MCP server with realistic tools, resources, and prompts for testing the MCP Explorer.

### Start

```bash
cd examples/mcp-demo-server
bash start.sh
# MCP endpoint: http://localhost:9200/mcp
```

### Connect in Wireflow

1. Go to **MCP Explorer**
2. Click **Add Server**
3. Name: `Demo Server`, Transport: `HTTP`, URL: `http://localhost:9200/mcp`
4. Click **Connect**

### Available capabilities

**Tools (11):**

| Tool | Description |
|------|-------------|
| `list_users` | List users, filter by role (admin/developer/viewer) |
| `get_user` | Get user by ID |
| `create_user` | Create user (10% chance of DB_TIMEOUT error) |
| `list_todos` | List todos, filter by completed/priority/assignee |
| `create_todo` | Create todo with title, priority, assignee |
| `complete_todo` | Mark todo as completed |
| `get_system_metrics` | Random CPU/memory/disk/network metrics |
| `get_logs` | Application logs with level filter (info/warn/error) |
| `run_health_check` | Health check of 5 services with random degradation |
| `generate_random_data` | Generate users/orders/products/events test data |
| `calculate` | Safe math expression evaluator |

**Resources (4):**

| URI | Content |
|-----|---------|
| `demo://users` | Full users list |
| `demo://todos` | Full todos list |
| `demo://server-info` | Server uptime, Node version, memory usage |
| `demo://logs` | Last 20 application logs |

**Prompts (3):**

| Prompt | Arguments | Purpose |
|--------|-----------|---------|
| `summarize_todos` | — | AI summary of todo priorities |
| `analyze_metrics` | — | AI analysis of system metrics |
| `draft_message` | `userId`, `topic` | Draft professional message to user |

### What to observe in Wireflow

1. **MCP Explorer** → Connect → Browse tools → Execute `get_system_metrics` → See JSON result
2. **MCP Explorer** → Read resource `demo://server-info` → See server metadata
3. **Capture** → Start local capture → Execute MCP tools → Switch to **MCP tab** → See MCP traffic
4. **Health Monitor** → Add `http://localhost:9200/health` → Monitor MCP server uptime
5. **API Tester** → Send POST to `http://localhost:9200/mcp` with JSON-RPC body → See raw MCP response

### Use cases

- **Learn MCP**: Understand the protocol by executing tools and reading resources
- **Test MCP Explorer**: Verify all tabs work (Tools, Resources, Prompts)
- **Sniff MCP traffic**: Capture and analyze MCP protocol exchanges
- **Demo AI integration**: Show how Wireflow exposes data to AI assistants

---

## Use Case Scenarios

### Scenario 1: Debug a production 500 error

```
1. Connections → Add SSH to production server
2. Capture → Select machine → Start
3. Reproduce the error
4. Find the 500 request in the table (highlighted red)
5. Click it → See request/response details
6. Source Process shows the PID → Click "Logs"
7. See the actual stack trace from the process
8. Use Replay to test with modified headers/body
9. Save session for post-mortem
```

### Scenario 2: Monitor API uptime for SLA

```
1. Health Monitor → Add targets for each critical endpoint
2. Set interval to 30s
3. Click Start
4. Leave running — data persists in SQLite
5. Check uptime % daily for SLA reporting
6. Review downtime incidents when issues occur
```

### Scenario 3: Trace a request across microservices

```
1. Start example microservices (bash examples/microservices/start.sh)
2. Capture → Start local capture
3. Send request to gateway: GET http://localhost:9089/api/v2/dashboard
4. Capture → Txns tab → See all correlated requests grouped together
5. See: Gateway → User Service + Order Service (parallel)
6. Click each to see timing and response
```

### Scenario 4: Generate API documentation

```
1. Capture traffic to your API (or load a saved session)
2. Sessions → Select session → Click "API Docs"
3. Choose Markdown or OpenAPI YAML
4. Paste into your docs repository
5. Includes: endpoints, methods, params, schemas, status codes, examples
```

### Scenario 5: AI-powered debugging with MCP

```
1. MCP Explorer → Start Wireflow MCP Server
2. Configure Claude Desktop with wireflow URL
3. In Claude: "Find all requests that took more than 2 seconds"
4. Claude calls search_requests → returns results from your captured data
5. In Claude: "Analyze the error patterns on /api/orders"
6. Claude uses analyze_errors prompt → provides pattern analysis
7. In Claude: "Replay the last failed POST to /api/users"
8. Claude calls replay_request → shows if the issue persists
```

### Scenario 6: Test APIs with environment variables

```
1. API Tester → Click {x} icon → Add variables:
   - BASE_URL = http://localhost:9089
   - TOKEN = your-jwt-token
2. URL: {{BASE_URL}}/api/v2/users
3. Auth tab → Bearer Token → {{TOKEN}}
4. Send → See response
5. Change BASE_URL to staging URL → re-send → compare
6. Save to collection for reuse
```

### Scenario 7: Create a mock server

```
1. Capture real traffic to your API
2. Save session
3. Sessions → Select session → Click "Mock Server"
4. Paste into a new directory
5. npm install && node server.js
6. Mock server runs on port 3000 with all captured routes and responses
7. Frontend team can develop against the mock without backend
```

---

## Data Storage

All data stored locally at:

```
~/Library/Application Support/wireflow/wireflow-data/
├── wireflow.db          # SQLite: exchanges, sessions, health checks, baselines, anomalies
├── connections.json     # Machine connections
├── targets.json         # API target patterns
└── filters.json         # Saved search filters
```

API Tester collections and MCP server configs are stored in `localStorage`.
