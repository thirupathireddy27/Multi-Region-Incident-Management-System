# Multi-Region Incident Management System

This project is a distributed backend for a multi-region incident management system that guarantees causal ordering using vector clocks. It demonstrates core distributed systems concepts such as vector clocks, conflict detection, asynchronous replication, and eventual consistency.

## Features

- **Vector Clocks:** Tracks causality of events to detect concurrent updates and network partition conflicts.
- **Asynchronous Replication:** Background process replicates state to other regional instances idempotently.
- **Conflict Resolution:** Detects conflicting multi-region updates and provides an API to manually resolve them.
- **Dockerized:** Fully contained multi-region simulation (US, EU, APAC) utilizing Docker Compose.

## Prerequisites

- Docker
- Docker Compose

## Setup and Running

1. **Clone the repository:**
   Ensure you are in the project root directory.

2. **Environment Variables:**
   A `.env.example` file is provided. The `docker-compose.yml` already defines the required environment variables inline to make the system fully plug-and-play.

3. **Start the System:**
   ```bash
   docker-compose up -build
   ```
   This command starts 3 database instances and 3 region instances (US, EU, APAC). Please allow up to a minute for all database healthchecks to pass and the FastAPIs to initialize.

## Architecture

The system consists of three identical full-stack nodes representing geographic regions:
- **region-us** (Database: `db-us`) - Exposed on port `8001`
- **region-eu** (Database: `db-eu`) - Exposed on port `8002`
- **region-apac** (Database: `db-apac`) - Exposed on port `8003`

Each region:
- Exposes a REST API for clients to perform CRUD operations on `incidents`.
- Has an internal replication endpoint `/internal/replicate`.
- Runs a background worker that polls local updates and broadcasts them to its configured peer regions (`PEER_REGIONS`).

## Simulating End-to-End Conflict

You can run the provided `simulate_partition.sh` script to understand how the system manages split brain and concurrent writes:

```bash
chmod +x simulate_partition.sh
./simulate_partition.sh
```

The script will:
1. Create an incident in `us`.
2. Introduce a network partition for the replication from `us` to `eu` (using a mock endpoint simulation).
3. Concurrently update in both `us` and `eu`.
4. Restore replication and trigger a merge.
5. Demonstrate that `version_conflict` evaluates to `true` locally in `eu`.
