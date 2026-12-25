# Tests

| Folder | Content |
| --- | --- |
| `automated/` | Tests that pass or fail. `helpers.js` starts a test server for them |
| `checks/performance.js` | Measures speed with 5,000 medicines |
| `checks/screens.js` | Compares every screen with its mockup |

Run these in the main folder of the project:

| Command | What it does |
| --- | --- |
| `npm test` | Runs all automated tests. Stop the demo first |
| `npm run performance` | Measures speed. Start `npm run emulators` in another terminal first |

# Results

Tests run on 25 December 2026, speed and screens on 23 December 2026, on a Windows 11 computer with the Firebase emulators, Node.js 26 and Chrome.

## Automated tests: 56 of 56 passed (`npm test`)

| File | Tests | Covers |
| --- | --- | --- |
| `rules.test.js` | 10 | Stock, expiry, FEFO, alternatives, order formula, validation, Arabic text |
| `access.test.js` | 10 | Every endpoint for every role, sessions, disabled users, error messages |
| `firestore-rules.test.js` | 6 | Direct database access is refused |
| `inventory.test.js` | 14 | Movements, limits, 20 simultaneous requests, double submits, alerts, history |
| `login-limit.test.js` | 1 | Password guessing is stopped |
| `demo.test.js` | 7 | The live demo without a server: roles, stock rules, saved changes, reset, accounts, screen sizes |
| `ui.test.js` | 8 | Real screens in Chrome for all roles, Arabic, phone width, export, print button |

## Speed with 5,000 medicines, 10,000 batches and 10,000 movements (`npm run performance`)

| Measured | Slowest | Limit |
| --- | --- | --- |
| Dashboards in the browser | 0.53 s | 3 s |
| Other pages in the browser | 1.45 s | 3 s |
| Search, server answer | 0.04 s | 5 s |
| Reports, server answer | 0.19 s | 5 s |
| Current stock report with all medicines drawn | 2.27 s | 5 s |
| 30 dashboards at the same moment | 0.27 s | 3 s |
| First dashboard after a server start | 0.77 s | 3 s |

These numbers are from emulators on one computer. A real database adds network time, and Cloud Run needs extra time to start after a quiet period, so measure again after deploying.

## Screens compared with the mockups

All 19 screens were captured at 1440 x 1024 and compared with their mockup: 0.2% to 3.2% of pixels differ. Most of that is different sample data. Intended differences are listed in [design.md](../docs/design.md). No screen scrolls sideways at 768 or 375 px.

## Not tested

- A real Firebase project, Cloud Run, the container image and the deployed indexes
- 99% availability and restoring a backup, which need the live system
- Barcode scanning with a real camera or scanner (typing a code uses the same search)
- Browsers other than Chrome, and the printed paper layout
