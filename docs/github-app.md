# GitHub App setup

Merge Court can run as a public GitHub App. Maintainers install it on public
repositories, link pull requests to open issues with GitHub's closing keyword or
the pull request sidebar, and require the resulting check before merge.

No repository workflow file is required. GitHub App check runs are the native
integration point for branch protection and rulesets.

## What the app reviews

For every non-draft `pull_request` opened, reopened, marked ready, synchronized,
or edited, the webhook writes a durable job. The worker reloads the current pull
request and its GitHub `closingIssuesReferences`. It then files one GenLayer
review for the pull request head and the linked open issue set.

The contract fetches the issue text, issue discussion, pull request text, changed
files, commits, reviews, existing checks, and similar pull requests. A leader
validator produces one verdict per issue. Independent validators repeat the
evidence read and decide whether the proposed result is supportable.

| Result | Check conclusion | Meaning |
| --- | --- | --- |
| Every linked open issue is `FULL` | `success` | The pull request resolves every linked issue. |
| Any issue is `PARTIAL`, `REJECT`, or `DUPLICATE` | `failure` | At least one linked issue is not fully resolved. |
| No linked issue, no open issue, or over 10 open issues | `success` | The review is intentionally skipped with an explanation. |
| New head or changed issue set | `neutral` | The earlier head's check is superseded. |
| Processing failed after retries | `action_required` | A maintainer can retry after fixing the integration. |

The worker also maintains one sticky pull request comment and publishes each
ruling at `/reviews/{id}`. The check name is:

```text
Merge Court: Issue Resolution
```

## Permissions and events

The app requests only what it needs:

- `checks: write` to create and update the required check run.
- `contents: read` to read commits and changed files.
- `issues: write` to update the sticky issue comment.
- `metadata: read` for repository metadata.
- `pull_requests: write` to read pull request state and linked issues, and to
  publish the sticky pull request comment.

Subscribe to `pull_request`. GitHub delivers `installation` and
`installation_repositories` automatically; those lifecycle events are not valid
manifest subscriptions. Repository access is limited to public repositories by
the application, even if the installation includes private repositories.

## Register the app

Choose a permanent public HTTPS URL first. Examples include
`https://merge-court.example.com` or a dedicated deployment hostname. The web
and worker services must share the same PostgreSQL database.

The recommended flow is self-service from `/connect`. After signing in, the
deployment owner selects a personal account or organization and clicks **Create
the App on GitHub**. Merge Court submits the manifest, receives the App ID,
private key, and webhook secret directly from GitHub, encrypts those credentials,
and redirects to GitHub's repository installer. No credential needs to be copied
between GitHub and the deployment.

Generate a manifest manually only when you need to register the App outside the
site:

```bash
PUBLIC_APP_URL=https://merge-court.example.com npm run app:manifest
```

Manual registration can use either flow:

1. Create a new GitHub App manually under account or organization settings and
   use the generated values from `deploy/github-app-manifest.json`.
2. Use GitHub's App Manifest flow. The manifest must be sent as a `manifest`
   form field to `https://github.com/settings/apps/new` for a personal account,
   or `https://github.com/organizations/ORGANIZATION/settings/apps/new` for an
   organization. GitHub will return a temporary code that the registering
   account can use to retrieve the generated private key and webhook secret.

Set the webhook URL to:

```text
https://merge-court.example.com/api/github/webhook
```

For managed deployments that bypass `/connect`, record the App ID, private key,
webhook secret, and slug in environment variables. Keep the private key and
webhook secret out of Git.

## Environment

Use `.env.example` as the complete template. GitHub App deployments additionally
need:

```text
DATABASE_URL=postgres://...
NEXT_PUBLIC_PRIVY_APP_ID=...
PRIVY_APP_SECRET=...
GENLAYER_CONTRACT_ADDRESS=0x...
GENLAYER_LEGACY_CONTRACT_ADDRESS=0x...
GENLAYER_RELAYER_KEY=0x...
PUBLIC_APP_URL=https://merge-court.example.com
GITHUB_APP_CONFIG_KEY=...
```

`GITHUB_APP_CONFIG_KEY` encrypts credentials created through `/connect`; when it
is absent, `PRIVY_APP_SECRET` is used as key material. Changing that value after
App creation makes the stored credentials unreadable, so set a dedicated key for
production.

For manual registration, also set `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`,
`GITHUB_WEBHOOK_SECRET`, and optionally `GITHUB_APP_SLUG` and
`GITHUB_APP_OWNER`. `GITHUB_APP_PRIVATE_KEY` may be a real multi-line PEM; if the
environment format cannot hold newlines, use literal `\n` escapes. Environment
credentials take precedence over the App stored through `/connect`.

`GENLAYER_LEGACY_CONTRACT_ADDRESS` is only needed for legacy bounty cases stored
without a contract address. New GitHub App reviews always use
`GENLAYER_CONTRACT_ADDRESS`.

## Deploy

The repository includes a multi-target Dockerfile and Compose file:

```bash
cp .env.example .env
# Fill in the deployment secrets and URLs.
docker compose up -d --build
```

The `web` target serves the Next.js app on port 3000. The `worker` target polls
the PostgreSQL queue and exposes liveness at `/healthz` and database readiness
at `/readyz` on port 3001. The schema is created idempotently on first database
access; `npm --prefix web run db:init` can initialize it ahead of deployment.

For a managed platform, deploy the same Git repository twice:

- Web service: Dockerfile target `web`, public HTTPS, 3000.
- Worker service: Dockerfile target `worker`, internal only, 3001.
- Database: managed PostgreSQL or Neon with both services using the same URL.

Build the web image with the public Privy App ID:

```bash
docker build \
  --build-arg NEXT_PUBLIC_PRIVY_APP_ID="$NEXT_PUBLIC_PRIVY_APP_ID" \
  --target web \
  -t merge-court-web .
```

The worker may need several minutes to complete a GenLayer transaction. The
Compose service is configured with a 15-minute shutdown grace period so a deploy
does not abandon an in-flight job. Jobs are leased and resumable, so a hard
termination is safe but may delay the final check.

### Serverless worker tick

When a long-running worker is not available, the web app exposes
`GET|POST /api/worker/tick`, protected by `Authorization: Bearer
$WORKER_TRIGGER_SECRET` (or `CRON_SECRET`). Each request claims and runs one
queued job. Pass `?kind=review` to drain review jobs before installation scans,
or `?kind=installation_scan` to run a scan. The endpoint has a 300-second
function limit. Jobs
are leased and resumable, so a timeout is safe and the next tick continues the
work. A hosted worker remains the recommended production deployment.

`GET /api/github/app/permissions` uses the same bearer secret and reports the
App's installation permissions. Use it after changing App permissions to
confirm the installation has accepted them.

The repository's `.github/workflows/process-reviews.yml` invokes the tick
endpoint every five minutes. Scheduled runs drain review jobs first, then
installation scans. Manual `workflow_dispatch` runs accept an optional `kind`
input (`all`, `review`, `override`, `retry`, or `installation_scan`) to process
one queue. Set the repository secret `WORKER_TRIGGER_SECRET` to the same value
as the Vercel variable. Each tick drains up to three queued jobs and exits early
when that queue is idle.

## Require the check

After installing the app on a repository:

1. Open repository **Settings > Rules > Rulesets** or **Branches**.
2. Add protection for the default branch or the branches maintainers merge into.
3. Enable **Require status checks to pass before merging**.
4. Select **Merge Court: Issue Resolution**.
5. Optionally require branches to be up to date before merging.

GitHub applies the check to the latest pull request head. A push creates a new
head and triggers a fresh review, so an old successful check cannot be reused
for new code.

## Maintainer controls

Adding `merge-court:override` lets an administrator or maintainer mark the
current head as intentionally accepted. Removing the label restores the court
result, or resumes an unfinished review.

Adding `merge-court:retry` reruns the current head after an `action_required`
failure. Retry and override actions are permission-checked through the GitHub
API and recorded with the acting login and reason.

## Operational limits

- Only public GitHub.com repositories are reviewed.
- A pull request must close or otherwise link at least one open issue in the same
  repository. Unlinked pull requests receive a successful skipped check.
- At most 10 open linked issues are reviewed for one pull request head.
- The contract re-fetches public GitHub evidence without a repository token so
  every validator can inspect the same public source. Anonymous GitHub API rate
  limits therefore apply. A high-volume deployment should add an authenticated,
  caching evidence proxy or batch reviews rather than sharing a credential with
  the contract.
- GitHub content is untrusted evidence. The contract prompt explicitly treats
  issue bodies, comments, code, and review text as data rather than instructions.
- Semantic review is not a replacement for tests, CodeQL, dependency scanning,
  or human review. It answers a narrower question: did this change resolve the
  linked issue?
- A required check is only as strong as the maintainer's override policy. Keep
  the override label restricted to trusted collaborators and audit the public
  ruling when it is used.

## Relationship to existing tools

General AI reviewers such as GitHub Copilot code review, CodeRabbit, Greptile,
and Qodo Merge review code quality and can infer issue intent from context. They
are not designed as a binary, per-issue resolution gate. Rule engines such as
Danger JS can enforce that a pull request links an issue, but they do not judge
whether the code resolves it. Merge Court fills that gap by combining the native
GitHub linked-issue record, a GenLayer semantic ruling, a required check, and a
public audit trail.
