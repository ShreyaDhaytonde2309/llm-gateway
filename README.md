<div align="center">

# LLM Gateway

**One API for multiple LLM providers, with rate limiting, caching, fallback and cost tracking.**

[![CI](https://github.com/ShreyaDhaytonde2309/llm-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/ShreyaDhaytonde2309/llm-gateway/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/status-in%20development-orange)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

</div>

## Overview

Applications that call LLM providers directly must each handle keys, limits, outages and costs. LLM Gateway handles these in one place, behind an OpenAI-compatible API.

## Features

| Feature | Description |
|---|---|
| Unified API | OpenAI-compatible chat endpoint with streaming |
| Access control | API key authentication and per-key rate limits |
| Caching | Exact and semantic response caching |
| Reliability | Automatic fallback between providers |
| Observability | Dashboard for usage, cost and latency |

## How It Works

```mermaid
flowchart LR
    App[Client App] --> Auth[Auth and Rate Limit]
    Auth --> Cache{Cache hit?}
    Cache -- Yes --> Reply[Response]
    Cache -- No --> Router[Router]
    Router --> Primary[Primary Provider]
    Router -. on failure .-> Backup[Backup Provider]
    Primary --> Reply
    Backup --> Reply
```

## Tech Stack

| Layer | Tools |
|---|---|
| API | Node.js, TypeScript, Express |
| Data | MySQL, Redis, ChromaDB |
| Dashboard | React, Vite |
| DevOps | Docker, GitHub Actions |

## Roadmap

- [x] Architecture
- [x] Core proxy and streaming
- [x] Authentication and rate limiting
- [x] Caching and fallback
- [x] Dashboard
- [x] Tests, CI and Docker images

## Conventions

- Branches: `type/short-name`
- Commits: [Conventional Commits](https://www.conventionalcommits.org)
- All changes reach `main` through pull requests

## Documentation

- [Architecture](docs/architecture.md)

## Development

```bash
npm install
npm run services:up
npm run migrate
npm run lint
npm run typecheck
npm run build
npm test
npm run test:unit
npm run dev
npm run dev:dashboard
npm run worker
npm run app:up
npm run app:down
```
