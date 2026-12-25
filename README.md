# Medora

**Pharmacy inventory and stock management system**

Medora is a web application that helps a pharmacy know what is on the shelf, what is about to expire and what to order next. It tracks every medicine by batch, records each stock movement, and gives each member of staff the screens their role needs, in English and Arabic.

## Live demo

**[Open Medora](https://nouratiya.github.io/medora/)** and choose Admin, Manager or Staff at the top of the page. No account is needed.

The demo runs entirely in your browser with sample data. It uses the same stock rules and permission checks as the full system, but your changes are saved only in your browser and are not shared with other people. The full system keeps its data in Cloud Firestore.

## Features

- **Medicine inventory:** search and filter by name, ingredient, category, stock and expiry status
- **Batch tracking:** quantities and expiry dates per batch, with the earliest expiry suggested first
- **Stock movements:** incoming and outgoing stock with a full history; expired batches cannot be sold
- **Alerts:** low stock, near expiry and expired medicines
- **Reorder list:** suggested order quantities with the supplier for each medicine
- **Alternatives finder:** medicines with the same active ingredient, strength and dosage form
- **Reports:** stock, low stock, expiry and movements
- **Three roles:** Admin, Pharmacist / Manager and Pharmacy Staff, each with its own dashboard
- **English and Arabic**, including right-to-left layout, on desktop, tablet and phone

## Built with

| Part | Technology |
| --- | --- |
| Frontend | HTML, CSS and JavaScript, no build step |
| Backend | Node.js, Express, Firebase Admin SDK |
| Database | Cloud Firestore |
| Accounts | Firebase Authentication |
| Hosting | Prepared for Google Cloud Run |

## Security

- The server checks the user's role on every request; hiding a button is never the only protection.
- The browser cannot write to the database directly.
- Passwords are stored only by Firebase Authentication, hashed.
- Each stock change and its history record are saved together or not at all.

## Getting started

You need [Node.js 22+](https://nodejs.org), Java 21+ (for the Firebase emulators) and Google Chrome (only for the browser tests). No Firebase account is needed.

Download or clone this repository, open a terminal in its folder, and run:

```
npm install
npm run demo
```

Open http://localhost:8080. The sample accounts are in `scripts/dev-accounts.json`; they exist only in the emulators. Stop with Ctrl+C.

| Command | What it does |
| --- | --- |
| `npm run demo` | Starts the emulators, adds sample data and runs the app |
| `npm test` | Runs every test with its own emulators (stop the demo first) |
| `npm run emulators` | Only the emulators, for the commands below |
| `npm run seed` | Resets the emulators to the sample data |
| `npm run dev` | Runs the app against running emulators and restarts on changes |
| `npm run build:demo` | Builds the live demo into `dist-demo/`; GitHub does this after every change |
| `npm run performance` | Measures speed with 5,000 medicines (emulators must be running) |

## Documentation

- [Folder guide](FOLDERS.md)
- [Tests and results](tests/README.md)
- [Design, data and decisions](docs/design.md)
- [Requirements](docs/requirements.md)
- [Put Medora online](docs/deployment.md)
