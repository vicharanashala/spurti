import { ApiError } from '../utils/ApiError.js';

// Terminal route: any unmatched path becomes a clean 404 through the error handler.
export const notFound = (req, _res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};
