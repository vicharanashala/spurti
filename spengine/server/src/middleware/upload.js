import multer from 'multer';

// In-memory upload for CSV ingests (parsed immediately, never written to disk).
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB is plenty for a participants export
});
