// Wraps an async route handler so rejected promises reach the Express error
// middleware instead of hanging the request. Keeps handlers free of try/catch noise.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
