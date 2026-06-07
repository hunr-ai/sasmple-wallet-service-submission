# Internal Crypto Wallet Backend

A JavaScript REST API for a simplified internal wallet ledger. It supports user registration, login, authenticated wallet lookup, in-platform transfers, and transaction history. It does not integrate with any blockchain, exchange, or custody provider.

## Architecture

- Runtime/framework: Node.js with Express
- Persistence: SQLite through Knex
- Schema management: Knex migrations
- Authentication: JWT bearer tokens in the `Authorization` header
- Password storage: bcrypt hashes
- Tests: Jest and Supertest

The service uses one platform currency and stores all money values as integer minor units in the database. API responses convert those values back to decimal numbers. New wallets are funded automatically from `INITIAL_WALLET_BALANCE` so fresh local/test users can exercise transfers immediately.

## Environment Variables

Copy `.env.example` to `.env` for local development if you want to override defaults.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | `development` | Runtime environment |
| `DATABASE_URL` | `./data/wallet.sqlite3` | SQLite database file |
| `JWT_SECRET` | `development-only-secret` | JWT signing secret; replace outside local development |
| `JWT_EXPIRES_IN` | `1h` | JWT lifetime |
| `PLATFORM_CURRENCY` | `USD` | Single currency used by all wallets and transactions |
| `INITIAL_WALLET_BALANCE` | `1000.00` | Demo/test funding for each newly created wallet |
| `BCRYPT_ROUNDS` | `10` | bcrypt cost factor |

## Setup

```bash
npm install
npm run migrate
npm run seed
npm start
```

For development with auto-reload:

```bash
npm run dev
```

Run tests:

```bash
npm test
```

Rollback the latest migration batch:

```bash
npm run rollback
```

## Seed Data

`npm run seed` creates two demo users if they do not already exist:

- `alice@example.com`
- `bob@example.com`

Both use password `Password123!` and receive a wallet funded with `INITIAL_WALLET_BALANCE`.

Registration also creates exactly one wallet for the new user and applies the same initial local/test funding.

## API Examples

Set a base URL:

```bash
BASE_URL=http://localhost:3000
```

Register:

```bash
curl -s -X POST "$BASE_URL/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"email":"carol@example.com","password":"Password123!","name":"Carol"}'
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

Transfer funds:

```bash
curl -s -X POST "$BASE_URL/transactions/transfer" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"toAddress":"wallet_recipient_address","amount":25.50}'
```

List transaction history:

```bash
curl -s "$BASE_URL/wallet/transactions" \
  -H "Authorization: Bearer $TOKEN"
```

## Endpoint Contract

### `POST /auth/register`

Request fields: `email`, `password`, optional `name`.

- `201` with `user.id` and `user.email`
- `400` for malformed input
- `409` for duplicate email

### `POST /auth/login`

Request fields: `email`, `password`.

- `200` with `token` and `user.email`
- `401` for invalid credentials

### `GET /wallet`

Requires `Authorization: Bearer <token>`.

- `200` with `address`, `balance`, and `currency`
- `401` for missing or invalid token

### `POST /transactions/transfer`

Requires `Authorization: Bearer <token>`.

Request fields: `toAddress`, `amount`.

- `201` with `transaction.id`, `transaction.amount`, `transaction.currency`, `transaction.status`, `transaction.senderAddress`, and `transaction.receiverAddress`
- `400` for missing fields, non-positive amount, invalid amount, self-transfer, or currency mismatch
- `404` for unknown recipient wallet
- `409` for insufficient funds

### `GET /wallet/transactions`

Requires `Authorization: Bearer <token>`.

Returns a top-level array. Each item includes `id`, `amount`, `currency`, `status`, `createdAt`, `senderAddress`, and `receiverAddress`.

## Data Model

- `users`: `id`, `email`, `password_hash`, `name`, `created_at`
- `wallets`: `id`, `user_id`, `address`, `balance`, `currency`, `created_at`
- `transactions`: `id`, `sender_wallet_id`, `receiver_wallet_id`, `amount`, `currency`, `status`, `created_at`

Constraints enforce unique user emails, one wallet per user, unique wallet addresses, foreign keys, and positive transaction amounts.

## Assumptions and Limitations

- `USD` is the default single platform currency, but it can be replaced with another single ticker such as `USDC` via `PLATFORM_CURRENCY`.
- Amounts are accepted as numbers or strings with up to two decimal places.
- Balances and transaction amounts are stored as integer minor units.
- Successful transfers are persisted with status `completed`; failed transfer attempts are rejected and not persisted.
- SQLite is used for deterministic local setup. A production deployment should use a server database such as PostgreSQL with row-level locking for higher transfer concurrency.
- JWT refresh tokens, account verification, rate limiting, and frontend UI are intentionally out of scope for this take-home service.
# sasmple-wallet-service-submission
