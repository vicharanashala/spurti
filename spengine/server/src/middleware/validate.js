import { ApiError } from '../utils/ApiError.js';

// Request validation via a Zod schema keyed by request part. Parsed (and coerced)
// values replace the raw ones, so handlers receive clean, typed input.
export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse({ body: req.body, params: req.params, query: req.query });
  if (!result.success) {
    return next(ApiError.badRequest('Validation failed', result.error.flatten().fieldErrors));
  }
  const { body, params, query } = result.data;
  if (body !== undefined) req.body = body;
  if (params !== undefined) req.params = params;
  if (query !== undefined) req.validatedQuery = query; // req.query is read-only in Express 5-style setups
  return next();
};
