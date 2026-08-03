import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { isProd } from '../config/env.js';

// Central error renderer. Normalises the common failure shapes (validation,
// duplicate-key, bad ObjectId) into consistent JSON so the client sees one contract.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, _req, res, _next) => {
  let status = err.statusCode ?? 500;
  let message = err.message ?? 'Internal server error';
  let details = err.details;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Validation failed';
    details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    status = 409;
    message = 'Duplicate value';
    details = err.keyValue;
  }

  if (status >= 500 && !(err instanceof ApiError)) {
    console.error('[error]', err);
  }

  const payload = { error: message };
  if (details) payload.details = details;
  if (!isProd && status >= 500) payload.stack = err.stack;

  res.status(status).json(payload);
};
