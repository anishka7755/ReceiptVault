import { createApp } from './app.js';
import { closePool, getPool } from './db/pool.js';

const port = Number(process.env.PORT) || 4000;

// Touch pool config at startup so missing env fails early.
getPool();

const server = createApp().listen(port, () => {
  console.log(`ReceiptVault API listening on port ${port}`);
});
// Longer than the host's proxy keeps a connection, or it may reuse one just as Node closes it
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;

/** A new deploy stops this one: finish the requests in progress first. */
function shutDown() {
  server.close(() => closePool().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
