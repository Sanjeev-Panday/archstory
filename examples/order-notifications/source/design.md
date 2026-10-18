# Order Notifications: Design {#s-order-notifications-design}

Version 1.0 · Sample design for the Architecture Story Agent (tiny: 3 services)

## 1. Purpose {#s-1}

When a customer places an order, they receive a confirmation email within one minute. Today the Order Service sends the email itself, inside the request that saves the order. When the email provider is slow, checkout is slow; when it is down, checkout fails.

This design moves email out of the checkout request.

## 2. Components {#s-2}

### 2.1 Order Service (existing, changed) {#s-2-1}

Saves orders to the Orders database, as today. It no longer calls the email provider. Instead, in the same database transaction that saves the order, it writes a row to a new `notification_outbox` table.

### 2.2 Notifier (new) {#s-2-2}

A small worker that reads unsent rows from `notification_outbox`, sends each email through the Email Provider, and marks the row sent. It runs as two replicas; each claims rows with `SELECT ... FOR UPDATE SKIP LOCKED` so the two never send the same row.

### 2.3 Email Provider (external) {#s-2-3}

A third-party email API. It accepts a message and returns an id. It is usually fast (p99 300 ms) but has had outages of up to 30 minutes.

### 2.4 Orders database (existing, changed) {#s-2-4}

The existing PostgreSQL database. It gains one table, `notification_outbox`, with columns `id`, `order_id`, `payload`, `status` (PENDING, SENT, FAILED), `attempts` and `next_attempt_at`.

## 3. Flows {#s-3}

### 3.1 Place an order {#s-3-1}

1. The customer submits the order; the Order Service validates it.
2. In one transaction, the Order Service inserts the order and an outbox row with status PENDING.
3. The Order Service returns success to the customer. Checkout no longer waits for email.

### 3.2 Send the confirmation {#s-3-2}

1. The Notifier polls the outbox every 2 seconds and claims up to 50 PENDING rows whose `next_attempt_at` has passed.
2. For each row, it calls the Email Provider.
3. On success, it sets status SENT. Sends are idempotent: the order id is passed as the provider's idempotency key, so a retry never sends a second email.

## 4. Failures {#s-4}

### 4.1 Email Provider down {#s-4-1}

Calls fail or time out after 5 seconds. The Notifier increments `attempts` and sets `next_attempt_at` with exponential backoff (5 s, 10 s, 20 s ... capped at 5 minutes). Orders keep being accepted; emails go out when the provider recovers.

### 4.2 Notifier crashes mid-send {#s-4-2}

The claimed row's lock is released when the connection drops, so the other replica picks it up. Because of the idempotency key (3.2), the customer still gets one email.

### 4.3 Too many attempts {#s-4-3}

After 10 failed attempts a row is set to FAILED and an alert is raised for the support team. FAILED rows are never retried automatically.

## 5. Decisions {#s-5}

### 5.1 Outbox table instead of a message queue {#s-5-1}

We write the notification to a table in the same database, in the same transaction as the order. Rejected alternative: publishing to a message queue after saving the order, because the order could be saved and the publish lost if the service crashed in between. The outbox makes "order saved" and "email due" one atomic fact.

### 5.2 Polling instead of database notifications {#s-5-2}

The Notifier polls every 2 seconds. Two seconds is well inside the one-minute target (section 1), and polling needs no extra infrastructure.

## 6. Later phases {#s-6}

- **SMS notifications** (phase 2): the same outbox, a second worker for an SMS provider. Designed, not built in phase 1.
