# Architecture

## Components

```mermaid
flowchart LR
    Client[Client App] --> API[Gateway API]
    Dashboard[Dashboard] --> API
    API --> Redis[(Redis)]
    API --> Chroma[(ChromaDB)]
    API --> Providers[LLM Providers]
    API --> MySQL[(MySQL)]
    Redis --> Worker[Log Worker]
    Worker --> MySQL
```

| Component | Responsibility |
|---|---|
| Gateway API | Authentication, rate limiting, caching, routing |
| Redis | Rate limit counters, exact cache, log queue |
| ChromaDB | Semantic cache |
| MySQL | Users, API keys, request logs, model prices |
| Log Worker | Moves request logs from the queue to MySQL |
| Dashboard | Usage, cost and latency views |

## Request Flow

1. Validate the API key
2. Check the rate limit
3. Look for an exact match, then a semantic match
4. On a miss, call the primary provider
5. On failure, call the backup provider
6. Stream the response to the client
7. Queue the request log

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service health |
| POST | `/v1/chat/completions` | Chat completion |
| POST | `/v1/keys` | Create an API key |
| DELETE | `/v1/keys/:id` | Revoke an API key |
| GET | `/v1/usage` | Usage, cost and latency summary, with optional `from`, `to` and `api_key_id` (admin token) |

## Data Model

```mermaid
erDiagram
    users ||--o{ api_keys : owns
    api_keys ||--o{ request_logs : generates
    users {
        bigint id PK
        string email UK
        datetime created_at
    }
    api_keys {
        bigint id PK
        bigint user_id FK
        string key_hash UK
        int rate_limit_per_minute
        datetime revoked_at
    }
    request_logs {
        bigint id PK
        bigint api_key_id FK
        string model
        string provider
        int prompt_tokens
        int completion_tokens
        decimal cost_usd
        int latency_ms
        string cache_status
        int status_code
        datetime created_at
    }
    model_prices {
        string model PK
        string provider
        decimal input_price_per_million
        decimal output_price_per_million
    }
```

## Folder Structure

```text
llm-gateway/
├── apps/
│   ├── gateway/
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── routes/
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   ├── repositories/
│   │   │   ├── providers/
│   │   │   ├── middleware/
│   │   │   ├── workers/
│   │   │   ├── types/
│   │   │   ├── utils/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/
│   └── dashboard/
├── docs/
├── .github/workflows/
├── docker-compose.yml
├── docker-compose.app.yml
└── README.md
```

## Layers

| Layer | Rule |
|---|---|
| Routes | Map URLs to controllers |
| Controllers | Handle request and response only |
| Services | Hold business logic |
| Repositories | The only layer that queries MySQL |
| Providers | One adapter per LLM provider, sharing one interface |

## Design Decisions

| Decision | Reason |
|---|---|
| OpenAI-compatible API | Existing apps only change their base URL |
| Hashed API keys | A database leak does not expose usable keys |
| Cache scoped per user | Responses never cross accounts |
| Queued logging | Database writes do not delay responses |
| Cache errors are ignored | A cache outage does not stop requests |
| Admin token guards key management | Keys can be issued before user accounts exist |
| Request logs keep the model name without a foreign key | Unpriced or invalid models are still logged, with no cost |
| Log queue moves entries to a processing list | An entry is removed only after the MySQL insert, so a worker crash loses nothing |
| Stream usage is always requested from the provider | Costs are tracked for streams, and the extra usage chunk is hidden unless the client asked for it |
| Rate limiter is a token bucket in one Redis script | The check and refill are atomic, Retry-After is exact, and a key may burst up to its per-minute allowance |
| Rate limiter fails open | A Redis outage does not stop requests |
| Exact cache key is a canonical hash of the request | The order of keys in the request JSON does not change the key |
| Streams are cached as the exact bytes sent | A hit replays the stream without calling the provider, and aborted or truncated streams are never stored |
| Cache-Control no-cache or no-store skips the cache | Clients can ask for a fresh answer, and the response reports HIT, MISS or BYPASS in X-Cache |
| Cache hits are logged with zero tokens | A hit costs nothing and shows as a hit in the request log |
| Semantic cache is checked only after an exact miss | The cheap Redis lookup runs first, and the embedding call is made only when it can help |
| Semantic cache only handles one-turn prompts | Only requests with a single user message and no assistant turns are matched by meaning, so a similar last message never skips earlier context |
| Semantic matches need the same user and the same request parameters | A hit never crosses accounts, and a different model, temperature or system prompt never matches |
| Semantic cache uses cosine similarity with a strict default threshold of 0.92 | A near miss is cheaper than a wrong answer, and SEMANTIC_CACHE_THRESHOLD tunes it |
| Semantic hits report SEMANTIC_HIT and are logged as semantic_hit | A hit by meaning is told apart from an exact hit in headers and logs |
| Semantic cache fails open and is off without CHROMA_URL | A ChromaDB or embeddings outage is treated as a miss and never fails a request |
| Fallback happens only on provider failures | Connection errors, timeouts, 5xx, 429, 401, 403 and invalid responses try the next provider, while other 4xx errors are the request's fault, so no other provider is tried and the client gets 502 with the provider status in the message |
| A failed provider is skipped for a cooldown | During an outage requests go straight to the backup instead of waiting on the failing provider, and a provider on cooldown is still tried last |
| Streams fall back only before the first byte | Once bytes reach the client the stream cannot move to another provider |
| The backup receives the same model name | The backup is an OpenAI-compatible provider that serves the model names clients already use |
| Embeddings use the primary provider only | Vectors from different models are not comparable |
| The answering provider is reported in X-Provider and logged | request_logs.provider says who answered, and is null for cache hits and failed requests |
| Usage is guarded by the admin token | The dashboard is an operator view that can look at any key, like key management |
| One usage call returns everything the dashboard shows | Totals, breakdowns and the time series come from one request and one time range |
| The time series is bucketed by the server and gaps are zero-filled | Ranges up to two days use hours and longer ranges use days, so a chart has at most 367 points |
| Cache hit rate is hits divided by hits plus misses | Bypassed and failed requests never consulted the cache, so they do not count |
| Latency is reported as average and p95 | A few slow requests show up in p95 without hiding in the average |
| The dashboard is a separate Vite app that calls the usage API | The gateway stays an API and the dashboard ships as static files |
| The dashboard keeps the admin token in sessionStorage | The token is forgotten when the tab closes, and a rejected token returns to the sign-in form |
| The dashboard proxies /v1 to the gateway in development | The browser sees one origin, so no CORS setup is needed until deployment |
| Dashboard response shapes are checked with zod | A gateway change that breaks the contract shows as an error instead of a blank chart |
| Charts are drawn as SVG without a chart library | Hover, keyboard reading and the table view stay small and fully under control |
| Every chart has a table view and arrow key reading | Values are readable without a mouse or color vision |
| Times in the dashboard are shown in UTC | The server buckets in UTC, so labels match the data on every machine |
| Both apps are tested with Vitest | One runner handles the gateway and the dashboard and runs TypeScript without a build |
| Unit tests need no services | npm run test:unit runs anywhere and covers utilities, routing, caching logic, config and the dashboard helpers |
| Integration tests run the real app with a fake provider | Auth, caching, rate limits, fallback, logging and usage are checked end to end against MySQL and Redis with no call to a real provider |
| Integration tests use Redis database 15 and delete only the rows they created | Local development data is never touched, and the suite refuses to run against Redis database 0 |
| The gateway and the log worker share one image | One build serves both, and the command picks the process |
| Migrations run from the same image as a one-shot job | The schema is applied by the same code that needs it, before the gateway and worker start |
| Runtime images hold production dependencies only and run as a non-root user | Smaller images with less to attack |
| Docker builds ignore every .env file | Secrets reach containers only as environment variables, never as image layers |
| The dashboard image proxies /v1 to the gateway and does not buffer responses | The browser sees one origin as in development, and streamed answers arrive as they are produced |
| CI runs the same npm scripts used locally | A check that passes on a laptop passes in CI, and changing a script changes both |
| CI applies the migrations to an empty MySQL database twice | A broken migration fails the pull request, and the second run shows the runner skips applied files |
