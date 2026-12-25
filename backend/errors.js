/** An error that is safe to show. `code` is translated by the browser. */
export class AppError extends Error {
  constructor(status, code, { params, fields } = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.params = params;
    this.fields = fields;
  }
}
export const fail = (status, code, extra) => { throw new AppError(status, code, extra); };
/** Business-rule failure tied to one form field. */
export const failField = (field, code, params, status = 422) =>
  fail(status, code, { params, fields: { [field]: { code, params } } });
