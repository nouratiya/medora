// Role table. The server enforces it on every request;
// the browser only uses it to decide what to draw.
export const ROLES = Object.freeze({ ADMIN: 'ADMIN', MANAGER: 'MANAGER', STAFF: 'STAFF' });

export const ROLE_NAMES = Object.freeze({
  ADMIN: 'Admin',
  MANAGER: 'Pharmacist / Manager',
  STAFF: 'Pharmacy Staff',
});

const { ADMIN, MANAGER, STAFF } = ROLES;

export const PERMISSIONS = Object.freeze({
  'medicines.view': [ADMIN, MANAGER, STAFF], // FR-04, FR-05, FR-25 to FR-27
  'medicines.manage': [ADMIN, MANAGER], // FR-15, FR-32
  'movements.view': [ADMIN, MANAGER, STAFF], // FR-14, FR-18
  'movements.record': [ADMIN, STAFF], // FR-10, FR-11
  'alerts.view': [ADMIN, MANAGER, STAFF], // FR-12, FR-13
  'reorder.view': [ADMIN, MANAGER], // FR-17
  'suppliers.manage': [ADMIN, MANAGER], // FR-16
  'reports.view': [ADMIN, MANAGER], // FR-18
  'users.manage': [ADMIN], // FR-06, FR-07
  'settings.manage': [ADMIN], // FR-08
});

export const can = (role, permission) => (PERMISSIONS[permission] ?? []).includes(role);
