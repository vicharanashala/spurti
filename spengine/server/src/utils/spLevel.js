// Permanent level from the monotonic peak SP. Spending SP (redemption) lowers the
// balance but never the level, so progression only ever moves forward.
export const spLevel = (highestSpEver) => Math.floor(Math.max(0, highestSpEver) / 100);
export const nextLevelAt = (highestSpEver) => (spLevel(highestSpEver) + 1) * 100;
