# Requirements FR-01 to FR-34

Test files are in `tests/automated/`.

| ID | Requirement | Where | Tested in |
| --- | --- | --- | --- |
| FR-01 | Log in with username and password | Sign in | access, login-limit, ui |
| FR-02 | Log out safely | Menu | access, ui |
| FR-03 | Only pages allowed by the role | Every page and API call | access, firestore-rules, ui |
| FR-04 | Search and filter medicines | Medicine Inventory | inventory, ui |
| FR-05 | Medicine list and details with batches | Medicine Inventory, Medicine Information | inventory, ui |
| FR-06 | Add, edit, disable, delete users | User Management | access, ui |
| FR-07 | Assign roles | User Management | access, ui |
| FR-08 | Categories, default minimum, warning period | Settings | inventory, ui |
| FR-09 | Admin can do everything | Role table | access |
| FR-10 | Record incoming medicines | Stock Movements | inventory, ui |
| FR-11 | Record outgoing medicines with reason | Stock Movements | inventory, ui |
| FR-12 | Low-stock alerts | Low-Stock Alerts | inventory, ui |
| FR-13 | Near-expiry and expired alerts | Expiry Alerts | inventory, ui |
| FR-14 | Stock movement history | Stock Movements, History | inventory, ui |
| FR-15 | Add, edit, deactivate medicines; keep history | Add / Edit Medicine | inventory, ui |
| FR-16 | Suppliers, linked to medicines | Suppliers | inventory, ui |
| FR-17 | Reorder list with suppliers | Reorder List | inventory, ui |
| FR-18 | Four reports | Reports | access, ui |
| FR-19 | Save data in a database | Firestore | all |
| FR-20 | Quantities update after each movement | Stock transaction | inventory |
| FR-21 | Low stock below the minimum | `shared/rules.js` | rules, inventory |
| FR-22 | Near expiry and expired by date | `shared/rules.js` | rules, inventory |
| FR-23 | Stop movements above the available quantity | Stock transaction | inventory, ui |
| FR-24 | Block expired batches, suggest earliest expiry | Stock transaction, Record Outgoing | rules, inventory |
| FR-25 | Medicine information page | Medicine Information | inventory, ui |
| FR-26 | Alternatives with stock badge | Alternatives Finder, Medicine Information | rules, inventory |
| FR-27 | Open an alternative's page | Alternatives Finder | ui |
| FR-28 | Dashboard of the user's role after login | Dashboard | ui |
| FR-29 | Admin dashboard | Dashboard | inventory, ui |
| FR-30 | Staff dashboard | Dashboard | inventory, ui |
| FR-31 | Manager dashboard | Dashboard | inventory, ui |
| FR-32 | Edit medicine information | Edit Medicine | inventory |
| FR-33 | Match alternatives by ingredient, strength, form | `shared/rules.js` | rules, inventory |
| FR-34 | "General information only" note | Medicine Information | ui |
