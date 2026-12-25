# Design, data and decisions

## Security

- The browser talks only to the Medora API. Firestore rules refuse **every** direct write, give active users limited page-by-page reads, and close everything else.
- Login: the server finds the account for the username, checks the password with Firebase Authentication, and sets a session cookie that scripts and other sites cannot use (10 hours). A wrong username and a wrong password get the same answer. Attempts are limited per username and address.
- Every request checks the cookie with Firebase and reads the role and status from the database. A role sent by the browser is ignored. Disabling a user or changing a role works on the next request.
- Logging out ends all sessions of that user, on every device.
- Passwords are stored only by Firebase Authentication, hashed.

## Firestore collections

| Collection | Fields |
| --- | --- |
| `users` | username, fullName, roleId, isActive, createdAt, lastLoginAt |
| `roles` | roleName (IDs `ADMIN`, `MANAGER`, `STAFF`) |
| `categories` | categoryName |
| `suppliers` | companyName, phone, email, createdAt, updatedAt |
| `medicines` | code, name, categoryId, supplierId, activeIngredient, strength, dosageForm, price, minimumStockLevel, generalUse, storageConditions, isActive, createdAt, updatedAt |
| `batches` | medicineId, batchNumber, expiryDate, quantity, createdAt, updatedAt |
| `stock_movements` | medicineId, batchId, movementType, quantity, reason, supplierId, notes, userId, movementDate, createdAt |
| `settings` | defaultMinimumStock, nearExpiryWarningDays, updatedBy, updatedAt |
| `system` | version counter, internal (see below) |

The total quantity is never stored; it is always the sum of the batches. Each stock movement updates its batch and writes the history record in one transaction.

The server keeps the inventory in memory for lists and reports. Every write raises a counter in `system`; each request reads the counter and loads only what changed. Stock movements never use this copy.

## Decisions where the documents were unclear

| Topic | Decision |
| --- | --- |
| Low stock | **Below** the minimum (FR-21). The mockup footnotes said "at or below", so their wording was changed. |
| Expired units | Counted in the total and labelled "N expired", but never as available. A medicine with only expired stock is out of stock. |
| Expiry date | A batch can be used up to and including that day, in the pharmacy's timezone. |
| Low-stock count | Includes out-of-stock medicines. "Within 30/60/90 days" each include the shorter period. |
| Dispensed and sold | One reason, "Dispensed or sold", as in the mockup. |
| Suggested order | Minimum x 2 minus stock, rounded up to the next 10. The mockup shows 30 for Cataflam, but its own formula gives 50. |
| Later batch chosen | Allowed only with a written reason. |
| Managers and movements | Can view the history, not record. To change it, edit `movements.record` in `shared/permissions.js`. |
| Suppliers | One supplier per medicine. |
| Deleting | Medicines are deactivated, never deleted. Users with history, suppliers with medicines or history, and categories in use cannot be deleted. |
| Admin safety | Admins cannot disable, delete or change the role of their own account, and one active Admin always remains. |
| Suggested actions | Derived from the mockup rows; reorder now at 60% of the minimum or less. |

## Differences from the mockups

- The Alternatives Finder is in every Admin menu; some mockups left it out.
- The Manager card shows units in stock instead of "All registered", because the total quantity is more useful.
- The Admin alert summary shows total units and medicines in its note.
- Expiry Alerts and reports also show batch numbers, medicine codes and expired units.
- The report footer shows the measured time instead of a fixed "under 5 seconds".
- The medicine page uses the "general information only" note (FR-34).
- The default minimum stock level is filled in when adding a medicine.
- White rectangles behind parts of the Stock Movements and Suppliers mockups were treated as an export error.
