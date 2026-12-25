/** Error answered by the server: a code, plus messages per field for forms. */
export class ApiError extends Error {
  constructor(status, { code = 'SERVER_ERROR', params, fields } = {}) {
    super(code);
    Object.assign(this, { status, code, params, fields });
  }
}
let onSignedOut = () => {};
export const whenSignedOut = (fn) => { onSignedOut = fn; };

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'medora', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { code: 'NETWORK' });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return data;
  const error = new ApiError(res.status, data?.error);
  if (['NOT_SIGNED_IN', 'SESSION_EXPIRED', 'ACCOUNT_DISABLED'].includes(error.code) && path !== '/auth/login') onSignedOut(error);
  throw error;
}
export const get = (path, query) => {
  const q = new URLSearchParams(Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return api('GET', q ? `${path}?${q}` : path);
};
export const post = (path, body) => api('POST', path, body ?? {});
export const put = (path, body) => api('PUT', path, body);
export const del = (path) => api('DELETE', path);
