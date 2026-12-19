// Tiny console logger shim so the realtime module can call logger.info without crashing
// in environments that haven't pulled in a structured logger. Replace with pino/winston later.
export const logger = {
  info: (...args) => console.log('[info]', ...args),
  warn: (...args) => console.warn('[warn]', ...args),
  error: (...args) => console.error('[error]', ...args),
};
