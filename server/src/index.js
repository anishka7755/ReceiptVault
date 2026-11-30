import { createApp } from './app.js';
import { getPool } from './db/pool.js';

const port = Number(process.env.PORT) || 4000;
const app = createApp();

// Touch pool config at startup so missing env fails early.
getPool();

app.listen(port, () => {
  console.log(`ReceiptVault API listening on port ${port}`);
});
