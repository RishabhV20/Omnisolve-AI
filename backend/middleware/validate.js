const { AppError } = require('../utils');

/** validate(schema, 'body' | 'params' | 'query') -> replaces req[part] with the parsed value. */
const validate = (schema, part = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[part] ?? {});
  if (!result.success) {
    const msg = result.error.issues.map((i) => `${i.path.join('.') || part}: ${i.message}`).join('; ');
    return next(new AppError(400, msg));
  }
  Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
  next();
};

module.exports = { validate };
