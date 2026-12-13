# Merge Court

Open source bounty disputes deserve better than whoever is still awake in Discord.

Merge Court is a GenLayer court for deciding whether a pull request actually solves the issue it claims to solve. It reads the live GitHub record, asks validators to judge the work, records a public ruling, and gives the filer a real appeal path.

It runs in two modes:

- **GitHub App:** review every non-draft pull request against the open issues it closes, then publish a required check and a sticky pull request comment.
- **Bounty desk:** accept an issue, a pull request, a bounty tier, and an amount, then return a public payout ruling with an appeal path.

The product is deliberately small. It is not another bounty marketplace.

## What happens

1. A contributor or maintainer enters a public GitHub issue and pull request.

2. The web app fetches the current titles, authors, changed files, and CI state.

3. The server files the case through its GenLayer relayer. The user never sees a wallet prompt and never signs a transaction.

4. The Intelligent Contract reads the evidence again for itself. Validators judge issue fit, code quality, tests, originality, and contributor engagement.

5. The court settles on full payout, partial payout, rejection, or duplicate work.

6. A filer who believes the evidence was misunderstood can appeal. GenLayer Optimistic Democracy sends the ruling to a larger validator group and applies the required bond.

There is no sample docket and no seeded case. If the court is empty, it is genuinely empty. The filing preview also comes from GitHub at request time.

## GitHub App

Maintainers can install Merge Court on a public repository and require the `Merge Court: Issue Resolution` check before merge. A ready pull request is reviewed against every open issue linked through GitHub's closing keywords or sidebar. The check passes only when every issue receives `FULL`; `PARTIAL`, `REJECT`, or `DUPLICATE` fails the check. Pull requests without an eligible linked issue receive an explicit successful skip.

Each new head SHA starts a fresh review. The earlier check is neutralized, and the new result is attached to the new head, so an old success cannot authorize new code. The worker also keeps one sticky pull request comment in sync and publishes the ruling at `/reviews/{id}`.

See [docs/github-app.md](docs/github-app.md) for registration, permissions, branch protection, deployment, maintainer overrides, and operational limits.

## The contract is the judge

`contracts/MergeCourt.py` owns every ruling and contributor reputation update. Neon stores a fast index for the web app, but it cannot invent or alter a verdict.

The contract uses a pinned GenVM runner. Its reviewer gathers live issue, pull request, changed-file, CI, contributor, and similar-work evidence. The validator independently repeats the review and compares the decision, payout, reason, evidence digest, duplicate result, contributor, and score ranges.

That comparison is the important bit. Five eloquent essays are not a payout decision. A stable verdict is.

The contract exposes sixteen public methods: ten views and six writes. The direct test suite covers the bounty lifecycle, the per-head issue-resolution path, all four verdicts, access rules, bonds, cancellation, duplicate filing, reputation, GitHub failures, stale heads, and validator disagreement.

## Product shape

The public docket is the first screen. It is built for scanning active reviews and settled rulings, not for selling the idea of a court. GitHub App rulings have their own public log at `/reviews`, separate from bounty cases, and omit installation and repository object identifiers.

The filing desk fetches GitHub evidence before a case can be opened. The personal casebook uses mandatory Privy GitHub OAuth sessions and enriches accounts with their public profile, repository history, pull request counts, and an experience score. The ruling page shows the validator scores, findings, evidence facts, chain transactions, and appeal action. Appeal notes are stored with the off-chain appeal record for context; they are not passed to validators, who rerun the ruling against the original on-chain case evidence.

The interface uses `#ffd60a`, `#ffffff`, and `#0b1215` in both light and dark modes. The balance mark appears in the header and browser tab.

## Architecture

`web` contains the Next.js application, API routes, Privy GitHub authentication, GitHub App webhook, Checks API client, PostgreSQL/Neon index, and sponsored GenLayer relayer. `web/src/worker.ts` is a standalone durable worker that claims queued reviews, polls GenLayer, retries transient failures, and publishes results.

`contracts` contains the Intelligent Contract.

`tests/direct` contains the fast contract suite.

`deploy` contains the Studio deployment, read-only verification, and GitHub App manifest tooling.

The browser sends protected requests with a Privy access token. The API verifies that token with Privy, requires a linked GitHub account, syncs the public profile and contribution history, and creates the local user record. Contract writes are signed by the server relayer. A user account never needs a wallet.

GitHub webhooks are signature-verified before a delivery is recorded. The web process only persists the delivery and queues a job; the worker performs slow GitHub and GenLayer work. PostgreSQL row locking lets multiple worker replicas claim jobs safely, and leases keep interrupted jobs recoverable.

## Local setup

Node 20 or newer, Python 3.12, and PostgreSQL or Neon are expected.

Create a Python environment and install the root and web tools:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
npm install
npm --prefix web install
```

Create the environment files from the complete template:

```bash
cp .env.example .env
cp .env.example web/.env.local
```

For the web application, set `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET`, `DATABASE_URL`, `GENLAYER_RPC`, `GENLAYER_CONTRACT_ADDRESS`, and `GENLAYER_RELAYER_KEY`. Set `GENLAYER_LEGACY_CONTRACT_ADDRESS` when working with bounty cases recorded against an older court instance.

For GitHub App mode, set `PUBLIC_APP_URL`. Open `/connect` to create the public
GitHub App through GitHub's manifest flow; its generated credentials are
encrypted in PostgreSQL and do not need to be copied into environment variables.
`GITHUB_APP_CONFIG_KEY` is optional and supplies the encryption key for those
stored credentials; without it, `PRIVY_APP_SECRET` is used as the key material.
Environment variables `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, and
`GITHUB_WEBHOOK_SECRET` remain available as an explicit override for managed
deployments. `GITHUB_TOKEN` is optional and only gives the bounty filing preview
more room under GitHub's public API rate limits.

`DEPLOYER_KEY`, `STUDIO_RPC`, and `CONTRACT_ADDRESS` are only needed for contract deployment. `NEXT_PUBLIC_PRIVY_APP_ID` must be a real 25-character Privy App ID at runtime; a format-only dummy value is enough for local build verification.

Initialize the database:

```bash
cd web
npm run db:init
cd ..
```

Start the app:

```bash
npm run dev
```

Start the review worker in a second terminal:

```bash
npm --prefix web run worker
```

The local court opens at `http://127.0.0.1:3000`. A local GitHub App also needs a
public HTTPS tunnel whose URL is used for both `PUBLIC_APP_URL` and the app's
webhook URL. Visit `/connect` to create and install the App from the browser.

## Verification

Run the full local suite:

```bash
npm run verify
```

For CI or a focused run, use the web commands directly:

```bash
npm --prefix web run lint
npm --prefix web run typecheck
npm --prefix web test
NEXT_PUBLIC_PRIVY_APP_ID=cl00000000000000000000000 npm --prefix web run build
```

`.github/workflows/verify.yml` runs the web checks with a format-only Privy ID and runs contract lint and syntax checks with Python 3.12. Contract execution tests additionally require `genlayer-test` to download the pinned GenVM runtime; if that artifact is unavailable, pytest stops during setup before collecting tests.

Run the browser layout and interaction checks while the app is running:

```bash
cd web
npm run test:visual
cd ..
```

The visual check covers desktop, mobile, light mode, dark mode, the live GitHub evidence preview, the GitHub sign-in dialog, horizontal overflow, and clipped controls.

Verify the deployed contract without writing a case:

```bash
npm run verify:studionet
```

This compares the local and deployed source hashes, checks the sixteen-method schema, and exercises all ten view methods.

## Studio deployment

The tracked Studio address in `deploy/addresses.json` predates the GitHub App review methods. Deploy a new instance with `npm run deploy:studionet` before enabling GitHub App reviews. The deployment command records the new address as the current contract and preserves the previous address as the legacy bounty contract.

The original bounty court was deployed to GenLayer Studio on August 30, 2026.

Contract address:

```text
0xdBe04349Fa4B64d9f3BbB13Ca5b4B92F582feF82
```

Deployment transaction:

```text
0x656fdfad8c3072cd2d2dec03f5e215911a89f26d23c1c27f2fd23704bc60d7cc
```

The public deployment record lives in `deploy/addresses.json`.

To deploy a new instance:

```bash
npm run deploy:studionet
```

The command waits for acceptance, rejects an explicit execution error, verifies the deployed source and schema, reads the initial state, writes the public deployment record, and updates the ignored local address settings.

## Security notes

Secrets belong only in ignored environment files. The repository templates contain names and public defaults, never credentials.

Public case APIs remove internal user identifiers. Ownership is checked again on the server before an appeal.

GitHub inputs accept only public issue and pull request URLs from the same repository. The contract repeats that validation before any case enters storage.

Neon is an index, not a source of truth. If the database and contract disagree, the contract wins. Courts tend to be fussy about that sort of thing.
