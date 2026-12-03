# Repository Guidelines

## Stack

Node.js with CommonJS, Express 4, and body-parser 1. The browser UI uses plain HTML, CSS, and JavaScript. The app stores its data in a JSON file.

## Module Map

- `server.js` serves the UI in `public/`, mounts the API routers, and serves printable invoices.
- `routes/` contains the products, orders, customers, and reports routers under `/api`.
- `lib/` contains order, inventory, pricing, coupon, tax, khata ledger, reporting, invoice, and date logic. `lib/store.js` reads and writes `data/db.json`.
- `config.js` defines the port, shop settings, GST rates, inventory defaults, and coupons.
- [Architecture diagram](docs/architecture.png) shows the modules and order flow.

## Commands

- `npm install` installs the existing dependencies.
- `npm start` runs `node server.js` on port 3000 by default. Set `PORT` to override it.
- Run `node --test` from the repository root to run the built-in `node:test` suite in `test/`. The `npm test` script is still a placeholder.

## Contributor Rules

- Write **characterization tests** before changing behaviour.
- Change only modules related to the assigned ticket.
- Tests must use in-memory fixtures and never touch `data/db.json`.
- Add no new dependencies.
