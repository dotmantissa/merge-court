# Merge Court

Open source bounty disputes deserve better than whoever is still awake in Discord.

Merge Court is a GenLayer court for deciding whether a pull request actually solves the issue it claims to solve. It reads the live GitHub record, asks validators to judge the work, records a payout recommendation, and gives the filer a real appeal path.

The product is deliberately small. It is not another bounty marketplace. A bounty platform can send an issue, a pull request, a bounty tier, and an amount. Merge Court returns a public ruling that can be used for payout.

## What happens

1. A contributor or maintainer enters a public GitHub issue and pull request.

2. The web app fetches the current titles, authors, changed files, and CI state.

3. The server files the case through its GenLayer relayer. The user never sees a wallet prompt and never signs a transaction.

4. The Intelligent Contract reads the evidence again for itself. Validators judge issue fit, code quality, tests, originality, and contributor engagement.

5. The court settles on full payout, partial payout, rejection, or duplicate work.

6. A filer who believes the evidence was misunderstood can appeal. GenLayer Optimistic Democracy sends the ruling to a larger validator group and applies the required bond.

There is no sample docket and no seeded case. If the court is empty, it is genuinely empty. The filing preview also comes from GitHub at request time.

## The contract is the judge

`contracts/MergeCourt.py` owns every ruling and contributor reputation update. Neon stores a fast index for the web app, but it cannot invent or alter a verdict.

The contract uses a pinned GenVM runner. Its reviewer gathers live issue, pull request, changed-file, CI, contributor, and similar-work evidence. The validator independently repeats the review and compares the decision, payout, reason, evidence digest, duplicate result, contributor, and score ranges.

That comparison is the important bit. Five eloquent essays are not a payout decision. A stable verdict is.

The contract exposes nine public methods. The direct test suite covers every one of them, including all four verdicts, access rules, bonds, cancellation, duplicate filing, reputation, GitHub failures, and validator disagreement.

## Product shape

The public docket is the first screen. It is built for scanning active reviews and settled rulings, not for selling the idea of a court.

The filing desk fetches GitHub evidence before a case can be opened. The personal casebook uses mandatory Privy GitHub OAuth sessions and enriches accounts with their public profile, repository history, pull request counts, and an experience score. The ruling page shows the validator scores, findings, evidence facts, chain transactions, and appeal action. Appeal notes are stored with the off-chain appeal record for context; they are not passed to validators, who rerun the ruling against the original on-chain case evidence.

The interface uses `#ffd60a`, `#ffffff`, and `#0b1215` in both light and dark modes. The balance mark appears in the header and browser tab.

## Architecture

`web` contains the Next.js application, API routes, Privy GitHub authentication, GitHub client, Neon index, and sponsored GenLayer relayer.

`contracts` contains the Intelligent Contract.

`tests/direct` contains the fast contract suite.

`deploy` contains the Studio deployment and read only verification commands.

The browser sends protected requests with a Privy access token. The API verifies that token with Privy, requires a linked GitHub account, syncs the public profile and contribution history, and creates the local user record. Contract writes are signed by the server relayer. A user account never needs a wallet.

## Local setup

Node 20 or newer and Python 3.12 are expected.

Install the root tools:

```bash
npm install
```

Install the web application:

```bash
cd web
npm install
cd ..
```

Create `.env` with `DEPLOYER_KEY`, `STUDIO_RPC`, and `CONTRACT_ADDRESS`.

Create `web/.env.local` with these values:

```text
NEXT_PUBLIC_PRIVY_APP_ID
PRIVY_APP_SECRET
SESSION_SECRET
DATABASE_URL
GITHUB_TOKEN
GENLAYER_RPC
GENLAYER_CONTRACT_ADDRESS
GENLAYER_RELAYER_KEY
NEXT_PUBLIC_GENLAYER_CONTRACT_ADDRESS
NEXT_PUBLIC_GENLAYER_NETWORK
```

`GITHUB_TOKEN` is optional for light local use. Adding one gives the evidence preview more breathing room under GitHub rate limits.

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

The local court opens at `http://127.0.0.1:3000`.

## Verification

Run the full local suite:

```bash
npm run verify
```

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

This compares the local and deployed source hashes, checks the nine method schema, and calls all five view methods.

## Studio deployment

Merge Court was deployed to GenLayer Studio on August 30, 2026.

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
