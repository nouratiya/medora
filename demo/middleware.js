// Browser stand-ins for helmet, compression, cookie-parser and express-rate-limit (demo only).
// The first three deal with network headers, which a page without a server does not have.
export default () => (_req, _res, next) => next();
export const ipKeyGenerator = (ip) => ip;
export const rateLimit = ({ windowMs, limit, keyGenerator, handler }) => {
  const failures = new Map();
  return (req, res, next) => {
    const key = keyGenerator(req);
    const recent = (failures.get(key) ?? []).filter((t) => t > Date.now() - windowMs);
    failures.set(key, recent);
    if (recent.length >= limit) return handler(req, res, next);
    res.finished = (status) => { if (status >= 400) recent.push(Date.now()); };
    return next();
  };
};
