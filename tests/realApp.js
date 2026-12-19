// Starts the real server on the test database, with fake AI and storage. Used by the real app tests.
import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

process.env.NODE_ENV = 'test'; // makes the pool use TEST_DATABASE_URL

/** Runs a Node script and waits until its output matches. */
async function start(args, options, pattern) {
  const child = spawn(process.execPath, args, options);
  const found = await new Promise((resolve, reject) => {
    let output = '';
    const read = (chunk) => {
      output += stripVTControlCharacters(String(chunk));
      const match = output.match(pattern);
      if (match) resolve(match[1]);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', () => reject(new Error(`${args[0]} stopped. ${output}`)));
  });
  return {
    found,
    stop() {
      child.removeAllListeners('exit');
      child.kill();
    },
  };
}

/** The server first brings the remote test database up to date, so this can take a while. */
export async function startRealServer() {
  const env = { ...process.env, NODE_ENV: 'test' };
  const { found, stop } = await start(['server/test/e2eServer.js'], { env }, /PORT=(\d+)/);
  return { port: found, stop };
}

/** The client on its own address, sending /api to the given server as Vercel does. */
export async function startClient(apiPort) {
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    API_URL: `http://127.0.0.1:${apiPort}`,
  };
  // Vite allows one server per project unless told otherwise; the other tests use npm run dev
  const args = ['../node_modules/vite/bin/vite.js', '--port', '5199', '--strictPort', '--bypass-lock'];
  const { found, stop } = await start(args, { env, cwd: 'client' }, /Local:\s+(http:\/\/localhost:\d+)/);
  return { url: found, stop };
}
