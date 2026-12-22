# KrishiHaat API

![Node.js](https://img.shields.io/badge/Node.js-339933)
![Express 5](https://img.shields.io/badge/Express-5-171717)
![MongoDB](https://img.shields.io/badge/MongoDB-00684A)
![Stripe sandbox](https://img.shields.io/badge/Stripe-sandbox-635BFF)
![Gemini](https://img.shields.io/badge/Gemini-AI-4285F4)

The Express API behind KrishiHaat, a farm-to-table harvest pre-order platform. It manages crop listings, batch inventory, buyer orders, Stripe sandbox payments, role-specific reporting, and Gemini-assisted harvest discovery.

[Client repository](https://github.com/Farez770/krishi-haat-client) · [Server repository](https://github.com/Farez770/krishi-haat-server) · Deployed API `<deployed-api-url>` (pending)

## Architecture

`index.js` validates configuration, connects to MongoDB, and initializes indexes before listening locally. `src/app.js` exports the Express app for Vercel and registers CORS, routes, and shared error handling. Database-backed requests await the same initialization on a cold invocation and reuse the connection on subsequent requests. The Stripe webhook receives the raw body before JSON parsing.

Feature modules in `src/modules/` group routes, controllers, services, and models where applicable. The modules cover crops, batches, orders, payments, admin, AI, and users. Shared authentication and role middleware live in `src/middleware/`.

### Authentication and access

BetterAuth runs in the Next.js application and issues JWTs. Protected Express requests use `Authorization: Bearer <jwt>`. Express validates the token using BetterAuth's public keys and loads the current user's role and verification status from MongoDB.

- **Buyers** can access their own orders and payment records and use the AI assistant.
- **Operators** can view their own batches and associated orders. Admin verification is required to create, edit, delete, or change the status of a batch.
- **Admins** can manage crops and operator verification and access platform analytics.

### Application collections

| Collection | Purpose and relationships |
| --- | --- |
| `user` | The BetterAuth user collection, shared with Express. Stores buyer, operator, and admin profiles and operator verification. |
| `crops` | Crop catalog referenced by `batches.cropId`. |
| `batches` | Harvest and stock records linked to the operator through `operatorId`. |
| `orders` | Buyer pre-orders linked through `buyerId` and `batchId`. Stores order-time prices, delivery details, and batch information. |
| `payments` | Stripe attempts linked through `orderId` and `batchId`. Stores provider identifiers, payment outcomes, and refund state. |

BetterAuth also maintains its own supporting auth collections.

## Main endpoints

Examples use the `/api` prefix. The same feature routes are also available without it. `GET /health` reports API and database connectivity.

| Feature | Method and path | Access |
| --- | --- | --- |
| Public catalog | `GET /api/crops`, `GET /api/batches`, `GET /api/batches/latest`, `GET /api/batches/:id` | Public |
| Crop management | `GET /api/crops/all`, `POST /api/crops`, `PATCH /api/crops/:id`, `DELETE /api/crops/:id` | Admin |
| Active crop picker | `GET /api/crops/active` | Verified operator or admin |
| Operator reporting | `GET /api/operator/stats`, `GET /api/batches/my-batches`, `GET /api/batches/:id/orders` | Operator, with ownership enforced |
| Batch management | `POST /api/batches`, `PATCH /api/batches/:id`, `PATCH /api/batches/:id/status`, `DELETE /api/batches/:id` | Verified operator, with ownership enforced |
| Buyer orders | `POST /api/orders`, `GET /api/orders/my-orders`, `GET /api/orders/:id`, `GET /api/orders/stats` | Buyer |
| Checkout and history | `POST /api/payments/checkout/:orderId`, `GET /api/payments/checkout/:orderId/status`, `POST /api/payments/checkout/:orderId/cancel`, `GET /api/payments/my` | Buyer |
| Stripe webhook | `POST /api/payments/webhook` | Stripe signature |
| Stripe return routes | `GET /api/payments/return`, `GET /api/payments/cancelled` | Browser redirects to the client |
| Admin reporting | `GET /api/admin/stats`, `GET /api/admin/batches`, `GET /api/admin/payments` | Admin |
| Admin user management | `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify`, `PATCH /api/admin/users/:id/unverify` | Admin |
| Harvest Assistant | `POST /api/ai/chat` | Buyer |

The public batch list accepts `search`, `category`, `district`, `sort`, and `page`. Sort choices are `latest`, `price-asc`, `price-desc`, and `harvest-asc`. Pagination returns nine records per page and includes `total`, `page`, `totalPages`, and `perPage`. The latest feed returns up to six open batches with stock. Admin user lists support a `role` filter, and admin batch and payment lists support a `status` filter.

## Stripe and order lifecycle

1. Order creation validates eligibility and quantity, snapshots the batch price and delivery charge, and saves an unpaid pending order. Stock stays available until payment verification.
2. Checkout creates or reuses a card-only Stripe sandbox Session using the stored total in BDT minor units. MongoDB indexes and Stripe idempotency keys protect payment attempts against duplicates.
3. A signed webhook or an authenticated status check retrieves Stripe's payment data. Fulfillment verifies the order association, amount, currency, and completed payment state before it changes inventory.
4. A MongoDB transaction records the valid payment and conditionally decrements stock. An eligible order becomes confirmed and paid. If the batch can no longer fulfill it, the order is cancelled and the payment enters the refund workflow.
5. Operator dispatch and delivery updates advance the associated orders. Cancelling an eligible batch queues paid orders for refunds. Refund outcomes are reconciled with Stripe.

## Gemini Harvest Assistant

`POST /api/ai/chat` accepts a question and recent conversation turns from a signed-in buyer. The Gemini SDK interprets preferences such as district, budget, and quantity. The service queries existing MongoDB crops and batches for recommendations and uses stored price and stock values for the returned matches. Chat history stays out of MongoDB.

## Technology stack

| Area | npm packages |
| --- | --- |
| HTTP API | `express`, `cors`, `dotenv` |
| Database | `mongoose`, `mongodb` |
| JWT verification | `jose` |
| Integrations | `stripe`, `@google/genai` |

## Run locally

Use Node.js 24, npm, and MongoDB Atlas or a local replica set that supports transactions. The [Next.js client](https://github.com/Farez770/krishi-haat-client#run-locally) must run for signed-in flows because it hosts BetterAuth.

```bash
git clone https://github.com/Farez770/krishi-haat-server.git
cd krishi-haat-server
npm ci
cp .env.example .env
```

In PowerShell, use `Copy-Item .env.example .env` for the copy step. Configure the following values in `.env`.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV`, `PORT` | Runtime mode and listening port. Local defaults are `development` and `5000`. |
| `MONGODB_URL` | Required connection URI. The server uses `krishi-haat-DB`. |
| `CLIENT_URL` | Next.js origin for CORS and payment redirects. Use `http://localhost:3000` locally. |
| `BETTER_AUTH_URL` | Next.js BetterAuth base URL for token validation and public key lookup. Match the client configuration. |
| `STRIPE_SECRET_KEY` | Server-only Stripe test secret key. Configure it to enable Checkout. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the Express Stripe webhook. Optional for local authenticated return verification and required for deployed payments. |
| `STRIPE_RETURN_BASE_URL` | Public Express origin used for Stripe return URLs. Local default is `http://localhost:5000` on the default port. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Server-only key for the assistant and optional model override. The default model is `gemini-3.1-flash-lite`. |

```bash
node index.js
curl http://localhost:5000/health
```

For Vercel, use the Express framework preset and the server repository root. Set the production `MONGODB_URL`, `CLIENT_URL`, and `BETTER_AUTH_URL` in the server project. The MongoDB user needs access to `krishi-haat-DB`, including permission to initialize the existing indexes. After deployment, check that `GET /health` returns `database: true`.

For deployed payments, set the Stripe test key, webhook signing secret, and Express return origin. Register the deployed `/api/payments/webhook` endpoint in Stripe test mode. Keep all server credentials out of Git.
