import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';
import { closePool, getPool } from '../src/db/pool.js';
import { createFakeProvider } from '../src/llm/fakeLlm.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { parseTranscript } from '../src/llm/schema.js';
import { hasSpeech } from '../src/rules/speech.js';

/** A 16 kHz mono WAV with a tone of the given loudness (0 to 1). */
function wav(loudness, seconds = 1) {
  const samples = 16000 * seconds;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24);
  buffer.writeUInt32LE(32000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(i / 6) * loudness * 32767), 44 + i * 2);
  }
  return buffer;
}

describe('voice rules', () => {
  it('tells speech from silence and room noise', () => {
    expect(hasSpeech(wav(0.3))).toBe(true);
    expect(hasSpeech(wav(0.05))).toBe(true);
    expect(hasSpeech(wav(0))).toBe(false);
    expect(hasSpeech(wav(0.004))).toBe(false);
    expect(hasSpeech(Buffer.alloc(10))).toBe(false);
  });

  it('accepts only the expected answer shape', () => {
    expect(parseTranscript('{"transcript": " chai 20 "}')).toBe('chai 20');
    for (const bad of ['', 'chai 20', '{"text": "x"}', '{"transcript": 1}', '{"transcript":"x","do":"y"}']) {
      expect(parseTranscript(bad)).toBeNull();
    }
  });
});

describe('POST /api/intake/transcribe', () => {
  const email = `voice-${Date.now()}@example.in`;
  let answer = () => '{"transcript": "chai 20 and auto 80"}';
  let heard = 0;
  const provider = createFakeProvider({
    onTranscribe: (args) => {
      heard += 1;
      return answer(args);
    },
  });
  const app = createApp({
    llmClient: createLlmClient({ primary: provider, timeoutMs: 1000 }),
    disableRateLimit: true,
  });
  let token;
  const send = (buffer, name = 'voice.wav') =>
    request(app)
      .post('/api/intake/transcribe')
      .set('Authorization', `Bearer ${token}`)
      .attach('audio', buffer, name);

  beforeAll(async () => {
    await runMigrations();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password: 'strong-password-123' });
    token = res.body.accessToken;
  });
  afterAll(async () => {
    await getPool().query('DELETE FROM users WHERE email = $1', [email]);
    await closePool();
  });

  it('returns the words and creates no expense', async () => {
    const res = await send(wav(0.3));
    expect(res.body).toEqual({ transcript: 'chai 20 and auto 80' });
    const list = await request(app).get('/api/expenses').set('Authorization', `Bearer ${token}`);
    expect(list.body.total).toBe(0);
  });

  it('never asks the model about silence', async () => {
    heard = 0;
    expect((await send(wav(0))).body).toEqual({ transcript: '' });
    expect(heard).toBe(0);
  });

  it('says so when no model answers', async () => {
    answer = () => {
      throw Object.assign(new Error('busy'), { kind: 'SERVER_ERROR' });
    };
    const res = await send(wav(0.3));
    expect(res.status).toBe(503);
    expect(res.body.error.message).toContain('Voice is busy');
  });

  it('rejects other files, missing files and signed-out users', async () => {
    expect((await send(Buffer.from('not audio'))).status).toBe(415);
    const none = await request(app)
      .post('/api/intake/transcribe')
      .set('Authorization', `Bearer ${token}`);
    expect(none.status).toBe(400);
    expect((await request(app).post('/api/intake/transcribe')).status).toBe(401);
  });
});
