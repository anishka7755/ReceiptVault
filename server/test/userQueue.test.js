import { describe, expect, it } from 'vitest';
import { runInUserQueue } from '../src/services/userQueue.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('user queue', () => {
  it('runs one user in order, others at the same time, and survives a failure', async () => {
    const log = [];
    const job = (name, ms) => async () => {
      log.push(`${name} start`);
      await wait(ms);
      log.push(`${name} end`);
      if (name === 'a1') throw new Error('broken');
      return name;
    };
    const results = await Promise.allSettled([
      runInUserQueue('a', job('a1', 40)),
      runInUserQueue('a', job('a2', 5)),
      runInUserQueue('b', job('b1', 5)),
    ]);
    expect(results.map((r) => r.value ?? r.reason.message)).toEqual(['broken', 'a2', 'b1']);
    expect(log).toEqual(['a1 start', 'b1 start', 'b1 end', 'a1 end', 'a2 start', 'a2 end']);
  });
});
