# Asset Manager

The local stack builds the Flask API and React frontend from source and runs PostgreSQL. NGINX serves the UI and proxies the API on the same origin. Only the UI listener is published, on localhost port 8090.

Create a root `.env` containing `POSTGRES_PASSWORD`, `SECRET_KEY`, `DEFAULT_ADMIN_USERNAME`, and `DEFAULT_ADMIN_PASSWORD`. Use a URL-safe random PostgreSQL password because Compose interpolates it into a database URL. Generate distinct secrets for the database, Flask session signing, and admin login. Run `docker compose up --build` and open http://localhost:8090. The admin settings are used when the database has no admin. Existing PostgreSQL volumes retain their original database users and passwords. When migrating an existing volume, configure its existing credentials or restore a backup into a fresh volume.

The API exposes liveness at `/healthz` and database readiness at `/readyz`. API calls require a session except login and CORS preflight. Set `SESSION_COOKIE_SECURE=true` in HTTPS deployments. The API supports `DATABASE_URL_FILE` and `SECRET_KEY_FILE` for mounted secret files, as well as file inputs for the one-time admin bootstrap. File settings take precedence over environment values. The API reads secrets at startup, so mounted secret rotation requires restarting the API to pick up a new value.

## Verify the baseline

Run the backend test from `backend/` with `python -m unittest discover -v` after installing its requirements. For the disposable Compose stack, run `python scripts/smoke.py` with `SMOKE_USERNAME` and `SMOKE_PASSWORD` set to the test account. It creates and removes a synthetic asset.

## Run the assignment history service locally

The core API now adds a history snapshot to its outbox in the same transaction as each history change. The Compose history service stores snapshots in its own PostgreSQL database and volume. The host-based demo also supports SQLite. Updates use the outbox ID to reject duplicates and older snapshots. A deletion event hides the history and prevents older events from restoring it. The frontend continues reading history through the original core API during this migration phase. Compose bootstraps tables at startup. EKS will need a versioned database migration and a separate migration job.

Set `HISTORY_SERVICE_TOKEN` to a dedicated random secret and `HISTORY_POSTGRES_PASSWORD` to a separate URL-safe password in the root `.env`. Then run:

```sh
docker compose --profile history up --build -d
docker compose exec backend flask --app app backfill-history
docker compose exec backend flask --app app compare-history
```

The profile starts a delivery worker that polls the outbox and retries failed HTTP deliveries. Backfill queues a snapshot for existing assets that have no history event yet. It can be rerun without duplicating queued snapshots. Run comparison after the worker has drained the outbox and while no one is editing assets. It reports mismatched asset IDs and the number of pending events. You can inspect delivery with `docker compose logs history-delivery`.

The history service listens only on the Compose network. The frontend keeps calling the original API URL. To rehearse the read switch after comparison succeeds, set `HISTORY_SERVICE_READS=true` in `.env` and run `docker compose --profile history up -d backend`. The core API uses the service only when its event ID matches the latest recorded update for that asset. If the service is behind, unavailable, or missing the record, the API reads its own database. To roll back, set the flag to `false` and recreate the backend the same way. For a strict read rehearsal, set `HISTORY_SERVICE_READS=required` after backfill and comparison. A missing or stale projection then returns HTTP 503. Assignments can still be saved while History is unavailable. Set the flag back to `true` to restore the fallback. This cutover covers reads. The API still maintains the legacy history table and uses it to build outbound snapshots.

Existing SQLite history volumes are preserved. To populate the new PostgreSQL history store, run `replay-history` from the same core database after starting the profile, then run `compare-history`. Outside Compose, set `HISTORY_DATABASE_URL` or mount a file and configure `HISTORY_DATABASE_URL_FILE`.

### Rebuild the local history database

For a recovery drill, create a separate, empty History Service datastore and point the CLI's `HISTORY_SERVICE_URL` and token at that instance. Keep the original database for rollback. Run:

```sh
flask --app app replay-history
flask --app app compare-history
```

Replay sends the last retained snapshot per asset, including deletions, without changing delivery status. It is safe to rerun after an interrupted recovery. Take care to stop writes or coordinate the final catch-up with the delivery worker before comparing or switching traffic. Recovery requires the retained outbox snapshots. The projection can only be rebuilt for assets represented in that outbox, so run backfill before rehearsing an outage.

### Backup and restore drill

1. Pause writes, drain the outbox, and confirm `compare-history` reports zero mismatches and pending events.
2. Back up the core PostgreSQL database with `pg_dump --format=custom`. Back up the history SQLite database with SQLite's online backup API.
3. Restore PostgreSQL with `pg_restore --exit-on-error` into a new empty database. Restore the SQLite backup to a new file and run `PRAGMA integrity_check` on it.
4. Point an isolated API and History Service at the restored databases. Run `compare-history`, run `replay-history`, and compare again. Confirm login, the current asset assignment, and the prior assignment timeline through the API before considering any cutover.

The local PostgreSQL 17 drill restored one demo asset with two assignment records. Both comparisons returned zero mismatches and zero pending events.

### Rehearse cutting over assignment writes

In an isolated copy, finish backfill and verify `compare-history` before enabling `HISTORY_OUTBOX_WRITES=true`. Use the same setting on every core API replica. New assignments, edited assignees, and returns then update the asset and queue the new full timeline in the same transaction. The API stops updating legacy assignment rows and requires a current History Service response for history reads. The last outbox snapshot per asset must be retained for subsequent writes and recovery.

After cutover, `compare-history` checks the History Service against the latest outbox snapshots when run with `HISTORY_OUTBOX_WRITES=true`. During an outage, assignment writes continue and history reads return HTTP 503 until delivery catches up. Leave the write flag enabled during recovery. Turning it off after cutover would resume from stale legacy rows. Restore from a coordinated backup or reconcile the two stores before reverting write ownership.

## CI/CD for development and production

Use a Jenkins multibranch job on a dedicated `asset-manager-ci` agent with Python, Node.js, Docker, Gitleaks, Trivy, the Sonar scanner, and the AWS CLI. Keep untrusted pull requests on isolated agents without an AWS identity or publishing access. Restrict the publishing agent identity to a trusted main-branch job in Jenkins. A Jenkinsfile branch condition does not enforce that trust boundary by itself. Configure the SonarQube installation as `asset-manager-sonarqube` and its Jenkins quality-gate webhook. Only protected main builds use the SonarQube connection and can publish.

Use `ansible/jenkins-agent-preflight.yml` against the agent inventory as the Jenkins service account to verify its tools and Docker daemon access.

ECR publishing is off by default. Before opting in, use the platform workspace’s separate `terraform/registry` root to create immutable `asset-manager-backend` and `asset-manager-frontend` repositories and give the trusted Jenkins agent a short-lived AWS role scoped to those repositories. Jenkins archives the ECR image digests. The backend image serves the core API, history service, or delivery worker according to its entry command.

The planned release environments are development and production. Use the Terraform development root first, then the production root. The production promotion should use the same reviewed image digests through Argo CD. The EKS apply, Jenkins host configuration through Ansible, Argo CD manifests, and Prometheus, Grafana, and ELK installation are separate implementation steps.
