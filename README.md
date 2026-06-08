# Internal Crypto Wallet Backend

A JavaScript REST API for a simplified internal USDC wallet ledger. It supports user registration, login, authenticated wallet lookup, mock deposit recording, internal user-to-user transfers, and scoped transfer history. It does not integrate with a blockchain, exchange, or custody provider.

## Architecture

- Runtime/framework: Node.js with Express
- Persistence: SQLite through Knex
- Schema management: Knex migrations
- Authentication: JWT bearer tokens in the `Authorization` header
- Password storage: bcrypt hashes
- Tests: Jest and Supertest

The service supports one asset, `USDC`. Money values are stored as integer minor units in the database and returned as decimal API values.

## Environment Variables

Copy `.env.example` to `.env` for local development if you want to override defaults.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | `development` | Runtime environment |
| `DATABASE_URL` | `./data/wallet.sqlite3` | SQLite database file |
| `JWT_SECRET` | `development-only-secret` in non-production | JWT signing secret; required when `NODE_ENV=production` |
| `JWT_EXPIRES_IN` | `1h` | JWT lifetime |
| `CORS_ORIGIN` | none | Optional comma-separated list of browser origins allowed by CORS |
| `PLATFORM_CURRENCY` | `USDC` | Single supported wallet asset |
| `INITIAL_WALLET_BALANCE` | `0.00` | Optional local/demo starting balance for newly created wallets |
| `BCRYPT_ROUNDS` | `10` | bcrypt cost factor |

## Setup

```bash
npm install
npm run migrate
npm start
```

`npm start` also runs pending migrations before listening, so a fresh reviewer environment can start deterministically. Running `npm run migrate` explicitly is still recommended when inspecting setup steps.

For development with auto-reload:

```bash
npm run dev
```

Run tests:

```bash
npm test
```

Seed demo users:

```bash
npm run seed
```

Rollback the latest migration batch:

```bash
npm run rollback
```

## Seed Data

`npm run seed` creates two demo users if they do not already exist:

- `alice@example.com`
- `bob@example.com`

Both use password `Password123!`. If `INITIAL_WALLET_BALANCE` is greater than zero, seed records a mock deposit for each demo wallet.

## API Examples

Set a base URL:

```bash
BASE_URL=http://localhost:3000
```

Register:

```bash
curl -s -X POST "$BASE_URL/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"carol@example.com","password":"Password123!"}'
```

Login:

```bash
curl -s -X POST "$BASE_URL/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"carol@example.com","password":"Password123!"}'
```

Get wallet:

```bash
TOKEN=replace-with-login-token
curl -s "$BASE_URL/wallet" \
  -H "Authorization: Bearer $TOKEN"
```

Record a deposit:

```bash
curl -s -X POST "$BASE_URL/wallet/deposits" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"txHash":"mock-chain-tx-1","assetSymbol":"USDC","amount":"100.00"}'
```

Transfer by recipient email:

```bash
curl -s -X POST "$BASE_URL/transfers" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"recipientEmail":"bob@example.com","amount":"25.50"}'
```

Transfer by recipient wallet id:

```bash
curl -s -X POST "$BASE_URL/transfers" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"recipientWalletId":2,"amount":"25.50"}'
```

List transfer history:

```bash
curl -s "$BASE_URL/transfers" \
  -H "Authorization: Bearer $TOKEN"
```

## Endpoint Contract

### `POST /auth/register`

Request JSON fields: `email`, `password`.

- `201` with `user.id` and `user.email`
- `400` for malformed registration input
- `409` for duplicate email

### `POST /auth/login`

Request JSON fields: `email`, `password`.

- `200` with `token`
- `401` for invalid credentials

### `GET /wallet`

Requires `Authorization: Bearer <token>`.

- `200` with `id`, `userId`, `assetSymbol`, and `balance`
- `401` for missing or invalid token

### `POST /wallet/deposits`

Requires `Authorization: Bearer <token>`.

Request JSON fields: `txHash`, `assetSymbol`, `amount`.

- `201` with `deposit.id`, `deposit.txHash`, `deposit.amount`, and `wallet.balance`
- `400` for missing fields, malformed input, or unsupported asset
- `409` for duplicate `txHash`
- `422` for invalid or non-positive amount

A `txHash` can credit a wallet only once.

### `POST /transfers`

Requires `Authorization: Bearer <token>`.

Request JSON fields: `amount` and either `recipientEmail` or `recipientWalletId`.

- `201` with `transfer.id`, `status`, `amount`, `senderWalletId`, and `recipientWalletId`
- `400` for malformed input or self-transfer
- `401` for missing or invalid token
- `422` for invalid amount, unknown recipient, or insufficient funds

A successful transfer debits the sender wallet, credits the recipient wallet, and persists the transfer in one database transaction.

### `GET /transfers`

Requires `Authorization: Bearer <token>`.

- `200` with `{ "transfers": [...] }`
- `401` for missing or invalid token

Returned transfers are scoped to the authenticated user. Senders see transfers they initiated, recipients see transfers they received, and unrelated users do not see unrelated ledger records.

Each transfer includes `direction` from the authenticated user's perspective: `sent` or `received`.

## Data Model

- `users`: `id`, `email`, `password_hash`, `name`, `created_at`
- `wallets`: `id`, `user_id`, `address`, `balance`, `asset_symbol`, `created_at`
- `deposits`: `id`, `wallet_id`, `tx_hash`, `amount`, `asset_symbol`, `created_at`
- `transfers`: `id`, `sender_wallet_id`, `recipient_wallet_id`, `amount`, `asset_symbol`, `status`, `created_at`

Constraints enforce unique user emails, one wallet per user, unique wallet addresses, unique deposit transaction hashes, foreign keys, positive ledger amounts, and non-negative wallet balances.

## Design Decisions and Assumptions

- `USDC` is the only supported asset.
- `JWT_SECRET` is required in production. Development and test environments keep a local-only fallback for convenience.
- CORS is disabled by default. Set `CORS_ORIGIN` to a comma-separated list of trusted frontend origins when browser access is needed.
- Wallets are created automatically during registration; `GET /wallet` also repairs a missing wallet for an authenticated user.
- Amounts are accepted as numbers or strings with up to two decimal places.
- Balances and ledger amounts are stored as integer minor units to avoid floating-point drift.
- Failed deposits and transfers do not mutate balances.
- The server applies pending Knex migrations before listening.
- SQLite transactions are sufficient for local review. A production deployment should use a server database with row-level locking or conditional balance updates for stronger concurrent transfer protection.
- JWT refresh tokens, account verification, pagination, rate limiting, and UI are intentionally out of scope for this challenge.
