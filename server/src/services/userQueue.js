const lastByUser = new Map();

/**
 * Runs one user's saves one after another. They would wait for each other in the database anyway
 * (acquireUserLock), but here the waiting ones hold no connection, so a burst from one user cannot
 * use up the pool and block everyone else. The database lock still protects several servers.
 */
export function runInUserQueue(userId, task) {
  const previous = lastByUser.get(userId) ?? Promise.resolve();
  const result = previous.then(task);
  const settled = result.then(
    () => {},
    () => {},
  );
  lastByUser.set(userId, settled);
  settled.then(() => {
    if (lastByUser.get(userId) === settled) lastByUser.delete(userId);
  });
  return result;
}
