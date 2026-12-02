# QSkip — Campus Canteen Pre-Order System

**Order ahead. Pick up on time. Skip the counter queue.**

QSkip is a database-backed campus canteen ordering app. Students browse the menu, choose a pickup slot, confirm a manager-approved order, and track preparation through pickup. Canteen managers review requests, control slot capacity, manage menu availability, and organize the live pickup queue.

Built as a DBMS project with **HTML, CSS, JavaScript, Node.js, Express, and MySQL 8**.

## Project at a glance

| | |
|---|---|
| **Users** | Students and canteen managers |
| **Frontend** | HTML, CSS and vanilla JavaScript |
| **Backend** | Node.js and Express REST API |
| **Database** | MySQL 8 with InnoDB |
| **Database objects** | 10 base tables, 5 views, 9 stored procedures and 3 triggers |
| **Payment** | Simulated for demonstration; no payment provider is connected |

## How QSkip works

1. A student selects available food and requests a pickup slot.
2. QSkip checks the slot’s remaining capacity and records the request.
3. The manager accepts or rejects the request, or proposes another slot.
4. The student reviews the offer and responds before it expires. An unanswered offer expires and the order is cancelled.
5. After the student accepts the agreed slot, they complete the simulated payment. Successful payment assigns a queue token and pickup code.
6. The manager prepares paid orders by pickup slot and marks them ready.
7. The student presents the pickup code; the manager verifies collection.

## Features

### Student experience

- Browse menu categories, prices and current item availability.
- Add items to a cart and choose an available pickup window.
- Receive manager decisions and respond to timed counter-offers.
- Pay using the project’s simulated UPI, card or cash flow.
- View order history, status, pickup token, pickup code and slot queue.

### Manager tools

- Review incoming orders and accept, reject or counter-offer.
- Manage menu items and their availability.
- Generate or close pickup slots and adjust slot capacity.
- Track paid orders through preparation, ready and collection.
- View daily sales and top-selling item reports.

## Order lifecycle

The diagram shows the order status transitions, including rejection, counter-offer expiry, cancellation and no-show handling.

![QSkip order status life cycle](docs/QSkip_Order_Status_Life_Cycle.png)

## Architecture

```mermaid
flowchart LR
    S[Student browser] -->|JSON API and session cookie| API[Express REST API]
    M[Manager browser] -->|JSON API and session cookie| API
    subgraph DB[MySQL 8 / InnoDB]
        T[Normalized tables]
        P[Stored procedures and triggers]
        V[Queue and reporting views]
        P --> T
    end
    API -->|Parameterized SQL| T
    API -->|Procedure calls| P
    API -->|Read queries| V
```

The browser app is served by Express. MySQL is the source of truth for menu data, pickup slots, orders, payments, negotiations, notifications and status history. Capacity-sensitive actions use database transactions and row locking. The backend runs expiry cleanup every five seconds by default.

## Database design

The project schema has **10 base tables**. The **5 views** are saved queries, not additional base tables; therefore, Workbench can display 15 objects when it lists both tables and views.

| Table | Purpose |
|---|---|
| `users` | Student and manager accounts |
| `categories` | Menu categories |
| `menu_items` | Food catalogue, prices, preparation load and availability |
| `time_slots` | Pickup windows and capacity usage |
| `orders` | Order owner, slot, status, token and pickup code |
| `order_items` | Order-to-menu junction with quantity and order-time price |
| `payments` | Simulated payment record |
| `negotiations` | Manager counter-offers and expiry times |
| `notifications` | Student alerts |
| `order_status_log` | Order lifecycle audit history |

**Views:** `manager_queue`, `daily_sales_report`, `top_selling_items`, `slot_availability`, and `queue_view`.

The schema uses primary and foreign keys, unique and check constraints, status enums, indexes, transactions, stored procedures and triggers. The normalized design keeps related data consistent while preserving order-time prices and audit history.

### Entity relationship diagram

![QSkip entity relationship diagram](docs/ER_Diagram.png)

## Run locally

### Prerequisites

- Node.js 18 or newer
- MySQL Server 8.0.16 or newer
- MySQL Workbench (recommended for database setup and the DBMS demonstration)

### 1. Create the database

Start the MySQL service. In MySQL Workbench, create and select the project database:

```sql
CREATE DATABASE canteen_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE canteen_db;
```

### 2. Initialize the schema and demo data

Run these scripts in MySQL Workbench, in this order:

1. `backend/database/schema.sql`
2. `backend/database/procedures_triggers_views.sql`
3. `backend/database/seed.sql`

> **Important:** `schema.sql` drops and recreates the project tables. `seed.sql` clears project rows before loading demo data. Back up any data you want to keep before running either script again.

### 3. Configure the backend

From the project root, copy the example environment file and edit it with your local MySQL credentials and a private session secret.

**PowerShell:**

```powershell
Copy-Item backend/.env.example backend/.env
```

**macOS / Linux:**

```sh
cp backend/.env.example backend/.env
```

The example uses `localhost:3306`, database `canteen_db`, and user `root`. Set `DB_PASSWORD` to your MySQL password. Do not commit `.env` or publish real credentials.

### 4. Install and start QSkip

```sh
cd backend
npm install
npm run dev
```

For a regular start without file watching, use `npm start` instead. Keep this terminal open while using the app; stop the server with **Ctrl+C**. Do not start a second server on port 3000 while one is already running.

Open [http://localhost:3000](http://localhost:3000). The backend health endpoint is [http://localhost:3000/api/health](http://localhost:3000/api/health).

To check the database objects and configuration, run this from the `backend` directory:

```sh
cd backend
npm run db:check
```

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Student | `student@canteen.com` | `student123` |
| Manager | `manager@canteen.com` | `manager123` |

These accounts are seeded for local demonstration only. Change or remove them before deploying the project anywhere public.

## Project files

```text
backend/
  database/       MySQL schema, seed data, views, procedures and demo queries
  routes/         Authentication, menu, slots, orders and manager APIs
  jobs/           Scheduled order expiry and no-show cleanup
  server.js       Express application entry point
frontend/
  student/        Student menu, cart, orders, queue and notifications
  manager/        Manager dashboard, orders, menu, slots and reports
  css/            Shared styles
  js/             API client, authentication and shared browser utilities
docs/             ER diagram, order-cycle images, report and presentation guide
```

## DBMS demonstration materials

- [Short project report (Word)](docs/QSkip_Short_Project_Report.docx)
- [Editable report source](docs/DBMS_Project_Report.md)
- [Project pitch and demo guide (Word)](docs/QSkip_Project_Pitch_and_Demo_Guide.docx)
- [Workbench query set](backend/database/demo_queries.sql)
- [ER diagram](docs/ER_Diagram.png)
- [Order lifecycle image](docs/QSkip_Order_Status_Life_Cycle.png)
- [Order workflow image](docs/QSkip_Working_Cycle.png)

## Security and project scope

- Passwords are stored as bcrypt hashes.
- The API enforces student and manager roles; protected pages also require a signed-in session.
- Database calls use parameterized SQL, and multi-step order operations use stored procedures and transactions.
- The demo session store is in memory, so users need to sign in again after a backend restart.
- Payment is simulated for this academic project and does not process real transactions.

## Troubleshooting

| Issue | What to check |
|---|---|
| `EADDRINUSE` on port 3000 | Another QSkip/Node server is already running. Stop it with Ctrl+C in its terminal, or change `PORT` in `backend/.env` before starting another instance. |
| `/api/health` says `database_unavailable` | Start MySQL, verify `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_NAME` in `backend/.env`, then restart the backend. |
| Missing procedure or view | Run the SQL scripts in the initialization order above. |
| Manager login fails | Confirm `seed.sql` completed in `canteen_db` and use the seeded manager credentials above. |
| Authentication expires after restart | This is expected with the local in-memory session store; sign in again. |
