import mongoose from 'mongoose';
import { env } from './env.js';

// Mongoose maintains its own connection pool; we connect once at boot and reuse it.
mongoose.set('strictQuery', true);

let connectingPromise = null;

export function connectDb() {
  // Guard against double-connect (e.g. server + seed in the same process).
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose.connection);
  if (connectingPromise) return connectingPromise;

  connectingPromise = mongoose
    .connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 20,
      autoIndex: env.NODE_ENV !== 'production', // build indexes in dev; do it explicitly in prod
    })
    .then((m) => m.connection);

  return connectingPromise;
}

export async function disconnectDb() {
  connectingPromise = null;
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

// Human-readable state for the health endpoint.
export function dbState() {
  return ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] ?? 'unknown';
}
