<p align="center">
  <img src="public/icons/icon.svg" width="120" alt="HTTP Observer" />
</p>

<h1 align="center">HTTP Observer</h1>

<p align="center">
  <strong>Cross-platform HTTP traffic monitor for debugging microservices</strong>
</p>

<p align="center">
  Passively captures HTTP traffic from local or remote machines via SSH, with real-time visualization, intelligent analysis, and automation tools that no other app offers.
</p>

<p align="center">
  Built with Electron + React + TypeScript + Tailwind CSS + SQLite
</p>

---

## What makes HTTP Observer different?

Unlike Charles Proxy, Fiddler, or Wireshark, HTTP Observer is designed specifically for **debugging microservices**:

- **No proxy configuration needed** - passively sniffs traffic using tcpdump
- **SSH remote capture** - monitor traffic on remote Linux servers from your Mac
- **Process identification** - see which process (node, python, java) made each request
- **Automatic anomaly detection** - alerts when endpoints slow down or start failing
- **Test & mock generation** - turn captured traffic into Jest tests or Express mock servers
- **API documentation** - auto-generates docs from observed traffic

---

## Features

### Core Capture
- **Passive HTTP sniffing** - captures traffic without configuring proxies, using `tcpdump` under the hood
- **Local capture (macOS/Linux)** - prompts for admin password, then sniffs all HTTP traffic
- **SSH remote capture** - connect to remote Linux machines and capture traffic over SSH
- **Multi-machine capture** - monitor multiple machines simultaneously
- **Process source resolution** - identifies which process made each request via `ss -tnp`
- **IPv4 and IPv6 support** - works with both `127.0.0.1` and `::1` loopback traffic
- **Real-time streaming** - requests appear in the UI as they happen

### Request Analysis
- **Full request/response detail** - method, URL, headers, body, query params, status code, duration
- **JSON Tree Viewer** - collapsible tree with click-to-copy values, Tree/Raw toggle
- **Request Diff** - select 2 requests and compare side-by-side (headers, body, params)
- **Request Replay** - re-send any captured request and see the new response
- **Copy as cURL** - one-click copy of any request as a curl command
- **Bookmarks** - star important requests for quick access
- **Annotations** - add notes to any request
- **Regex Search** - search across URLs, headers, bodies with regex support

### Views
| View | Description |
|------|-------------|
| **Table** | Classic request list with virtual scrolling (handles thousands of requests) |
| **Timeline** | Waterfall view showing request duration bars over time |
| **Stats** | Endpoint statistics: count, avg/p95 latency, error rate, sortable |
| **Chains** | Request chain tracing - see how API-A calls API-B calls API-C |
| **Transactions** | Groups requests by correlation ID (X-Request-ID, traceparent, etc.) |

### Dashboard
- **Real-time charts** - requests/second (LineChart), status code distribution (PieChart), top endpoints (BarChart)
- **Anomaly detection** - automatic alerts for latency spikes, error bursts, and degrading endpoints
- **Endpoint health scores** - 0-100 score per endpoint based on error rate, latency, consistency
- **Error pattern recognition** - detects temporal patterns, cascade failures, source-specific errors
- **Rate limit monitoring** - tracks X-RateLimit headers and predicts when you'll be throttled
- **Payload analysis** - identifies oversized responses and suggests optimizations
- **Service dependency graph** - interactive graph with "what breaks if this service goes down?" simulation
- **Request flow map** - SVG diagram showing which processes call which APIs

### Automation & Export
| Feature | Description |
|---------|-------------|
| **Generate Jest tests** | Copy a ready-to-run Jest test from any captured request |
| **Generate cURL flow script** | Select multiple requests and generate a chained bash script with automatic token extraction |
| **Export Postman Collection** | Export session as importable Postman collection |
| **Generate Mock Server** | Export session as a standalone Express server with all routes and real responses |
| **Generate API Docs** | Auto-generate Markdown documentation with schemas, params, status codes, examples |
| **Export HAR** | Standard HTTP Archive format |
| **Export CSV** | Tabular format for spreadsheets |
| **Export JSON** | Raw exchange data |

### Sessions & Persistence
- **SQLite database** - all captured data persists between app restarts
- **Save sessions** - snapshot your capture for later analysis
- **Compare sessions** - side-by-side performance comparison between two sessions
- **Compare with live** - compare a saved session against current live traffic
- **Performance regression detection** - "3 endpoints regressed, 1 improved, 12 stable"
- **Persisted baselines** - anomaly detection remembers historical latency averages
- **Saved filters** - save and quickly apply filter combinations

### Smart Features
- **Smart endpoint grouping** - `/api/users/123` and `/api/users/456` automatically grouped as `/api/users/{id}`
- **API contract validation** - learns JSON response schemas and detects when they change
- **A/B benchmark** - mark "Before" and "After" to compare performance impact of changes
- **Error cascade detection** - detects when one endpoint's failures cause another to fail
- **Keyboard shortcuts** - `Ctrl+K` search, arrows navigate, `B` bookmark, `Esc` close, `Ctrl+S` save

### Connections
- **Local machine** - current machine with OS auto-detection
- **SSH remote** - host, port, username with 3 auth methods:
  - SSH Key (path to private key)
  - Password
  - SSH Agent
- **Connection testing** - verify connectivity and detect remote OS
- **Auto-reconnect** - SSH keepalive to maintain long-running captures

---

## Getting Started

### Prerequisites
- **Node.js** 18+
- **macOS or Linux** (Windows support planned)
- **tcpdump** (pre-installed on macOS and most Linux distros)

### Install
```bash
git clone <repo-url>
cd http-observer
npm install --legacy-peer-deps
npx electron-rebuild -f -w better-sqlite3
```

### Development
```bash
npm run dev
```

### Build
```bash
# Build for current platform
npm run build

# Package as distributable
npm run package:mac    # .dmg + .zip
npm run package:linux  # .AppImage + .deb
npm run package:win    # .exe + portable
```

---

## Usage

### 1. Add a Connection
Go to **Connections** and add either a local machine or an SSH remote server.

### 2. Set API Targets (optional)
Go to **API Targets** and add patterns like `localhost:8089` or `*.api.example.com` to filter which traffic you want to capture.

### 3. Start Capturing
Go to **Capture**, select your machine(s), and click **Start**. On macOS you'll be prompted for your admin password (needed for tcpdump). On SSH, the password is sent automatically.

### 4. Make Requests
Use Postman, curl, your browser, or any tool normally. All HTTP traffic matching your targets will appear in real-time.

### 5. Analyze
- Click any request to see full details
- Switch to **Timeline**, **Stats**, **Chains**, or **Transactions** views
- Check the **Dashboard** for charts, anomalies, health scores, and dependency graphs
- Use **Replay** to re-send requests, **Diff** to compare, **Bookmark** to save

### 6. Export
- **Save Session** to persist your capture
- Generate **Jest tests**, **Mock servers**, **API docs**, **Postman collections**, or **cURL scripts**

---

## Architecture

```
http-observer/
├── electron/               # Main process (Node.js)
│   ├── main.ts             # App window + lifecycle
│   ├── preload.ts          # IPC bridge with channel whitelist
│   ├── ipc/                # IPC handlers (capture, connections, sessions, etc.)
│   └── services/
│       ├── capture/        # tcpdump execution + parsing + process resolution
│       ├── connection-manager/  # Local + SSH connections (ssh2 library)
│       └── storage/        # SQLite database (better-sqlite3)
├── shared/                 # Shared types + IPC channel definitions
├── src/                    # Renderer process (React)
│   ├── components/         # UI components (json-tree, diff, timeline, charts, etc.)
│   ├── hooks/              # Zustand store, anomaly detector, keyboard shortcuts
│   ├── lib/                # Utilities (smart-grouping, test-generator, mock-generator, etc.)
│   ├── pages/              # Dashboard, Capture, Connections, Targets, Sessions, Settings
│   └── styles/             # Tailwind CSS with Metronic-inspired theme
└── public/icons/           # App icons (SVG + PNG)
```

### Tech Stack
- **Electron 32** - cross-platform desktop app
- **React 19** - UI framework
- **TypeScript** - type safety
- **Tailwind CSS 4** - styling with dark/light theme
- **Zustand** - state management
- **SQLite** (better-sqlite3) - persistent storage
- **ssh2** - SSH connections
- **Recharts** - dashboard charts
- **@tanstack/react-virtual** - virtual scrolling for large datasets
- **electron-vite** - build system
- **Radix UI** - accessible UI primitives

---

## Data Storage

All data is stored locally in:
```
~/Library/Application Support/http-observer/http-observer-data/
```

| File | Contents |
|------|----------|
| `http-observer.db` | SQLite database with exchanges, sessions, baselines, schemas, anomalies |
| `connections.json` | Machine connection configurations |
| `targets.json` | API target patterns |
| `filters.json` | Saved search filters |

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/Cmd + K` | Focus search bar |
| `Ctrl/Cmd + S` | Save current session |
| `Arrow Up/Down` | Navigate between requests |
| `Enter` | Open selected request detail |
| `B` | Toggle bookmark on selected request |
| `Escape` | Close detail panel / clear search |

---

## License

MIT
