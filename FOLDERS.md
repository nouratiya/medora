# Folder guide

```
medora/
├── frontend/     what the user sees in the browser
├── backend/      the server: login, permissions, stock, reports
├── shared/       rules used by both the frontend and the backend
├── database/     Firestore security rules and indexes
├── demo/         runs the app in the browser for the live demo
├── scripts/      sample data and first Admin
├── tests/        all tests, with their own guide
├── docs/         design decisions and requirements
└── (settings)    package.json, firebase.json, Dockerfile and similar
```

## frontend/

| File | Content |
| --- | --- |
| `index.html` | The one HTML page that loads the app |
| `logo.svg` | Medora logo |
| `css/app.css` | All colours, spacing and layout, including phone and Arabic layout |
| `js/main.js` | Menu, page addresses and which role may open each page |
| `js/ui.js` | Building blocks: buttons, cards, tables, forms, messages |
| `js/api.js` | Sends requests to the backend |
| `js/i18n.js`, `js/ar.js` | Language switch and Arabic text |
| `js/messages.js` | Error and success messages |
| `js/icons.js` | Icons |

| Page file in `js/pages/` | Screens |
| --- | --- |
| `auth.js` | Login |
| `dashboards.js` | Admin, Manager and Staff dashboards |
| `medicines.js` | Medicine Inventory, Add / Edit Medicine, Medicine Information, Alternatives Finder |
| `movements.js` | Stock Movements: incoming, outgoing, history |
| `alerts.js` | Expiry Alerts, Low-Stock Alerts, Reorder List |
| `reports.js` | Reports |
| `admin.js` | Suppliers, User Management, Settings |

## backend/

| File | Content |
| --- | --- |
| `index.js` | Starts the server |
| `app.js` | Every API address, with the permission it needs |
| `session.js` | Login, logout and the role check on every request |
| `firebase.js` | Connection to Firebase |
| `store.js` | Keeps the inventory in memory so lists and reports are fast |
| `config.js` | Reads the settings from environment variables |
| `errors.js` | Errors that are safe to show |
| `services/stock.js` | Incoming and outgoing stock |
| `services/medicines.js` | Medicines and alternatives |
| `services/insights.js` | Alerts, reorder list, dashboards, reports |
| `services/admin.js` | Users, suppliers, categories, settings |

## shared/

| File | Content |
| --- | --- |
| `permissions.js` | What each role may do |
| `rules.js` | Low stock, expiry, earliest-expiry-first and order formulas |
| `validate.js` | Checks for every form field |

## database/

| File | Content |
| --- | --- |
| `firestore.rules` | Blocks direct access to the database |
| `firestore.indexes.json` | Indexes for the movement history |

The collections and their fields are listed in [docs/design.md](docs/design.md).

## scripts/

| File | Content |
| --- | --- |
| `demo.js` | Runs the app with sample data (`npm run demo`) |
| `seed.js` | The sample data |
| `dev-accounts.json` | Sample logins, for the local emulators only |
| `build-demo.js` | Builds the live demo |
| `create-admin.js` | Creates the first Admin in a real Firebase project |

## demo/

The live demo has no server. These files stand in for Firebase and Express inside the browser, so the real code in `backend/` can run there. The full system does not use them.

| File | Content |
| --- | --- |
| `boot.js` | Starts the demo and draws the bar at the top |
| `firebase.js` | Keeps data and accounts in the browser |
| `express.js`, `middleware.js`, `node.js` | Stand-ins for the server libraries |
| `demo.css` | Style of the bar |

`.github/workflows/demo.yml` publishes the demo after every change.

## tests/

`automated/` holds the tests that `npm test` runs. `checks/` holds the speed measurement and the mockup comparison. See [tests/README.md](tests/README.md).

## docs/

| File | Content |
| --- | --- |
| `design.md` | Security, database collections, decisions, differences from the mockups |
| `deployment.md` | How to put Medora online |
| `requirements.md` | FR-01 to FR-34: where each one is and which test covers it |

## Files that must stay at the top level

npm, Firebase, Docker and Git look for these here:

| File | Content |
| --- | --- |
| `package.json`, `package-lock.json` | Commands and libraries |
| `firebase.json` | Firebase and emulator settings |
| `Dockerfile`, `.dockerignore`, `.gcloudignore` | Packaging for Cloud Run |
| `.env.example` | Template for the online settings |
| `.env.emulator` | Local settings, no secrets |
| `.gitignore` | Files that Git must not upload |
| `node_modules/` | Downloaded libraries. Created by `npm install`; never edit or upload it |
