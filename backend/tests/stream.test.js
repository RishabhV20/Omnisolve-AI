process.env.JWT_SECRET = 'x'.repeat(40);

jest.mock('../models/Query');
jest.mock('../models/Chunk');
jest.mock('../services/aiService', () => {
  const real = jest.requireActual('../services/aiService');
  return {
    ...real,
    streamAnswer: async function* () { yield 'Hello '; yield 'world'; },
    generateAnswer: jest.fn().mockResolvedValue('Hello world'),
  };
});

const request = require('supertest');
const jwt = require('jsonwebtoken');
const Query = require('../models/Query');
const Chunk = require('../models/Chunk');
const ai = require('../services/aiService');
const { createApp } = require('../app');

const app = createApp();
const auth = { Authorization: `Bearer ${jwt.sign({ email: 'a@b.com' }, process.env.JWT_SECRET, { subject: '64b7f0c2a1b2c3d4e5f60789' })}` };

beforeEach(() => {
  Chunk.exists.mockResolvedValue(null);
  Query.findOneAndUpdate.mockResolvedValue({});
});

test('SSE stream emits meta, tokens, done and saves the chat', async () => {
  const r = await request(app).post('/api/solve/stream').set(auth).send({ question: 'unique-stream-question' });
  expect(r.status).toBe(200);
  expect(r.headers['content-type']).toMatch(/text\/event-stream/);
  expect(r.text).toMatch(/event: meta/);
  expect(r.text).toMatch(/event: token\ndata: {"text":"Hello "}/);
  expect(r.text).toMatch(/event: done/);
  const [filter, update] = Query.findOneAndUpdate.mock.calls[0];
  expect(filter.userEmail).toBe('a@b.com');
  expect(update.$push.messages.$each[1].content.summary).toBe('Hello world');
});

test('second identical stateless question is served from cache (no model call)', async () => {
  const first = await request(app).post('/api/solve').set(auth).send({ question: 'cache me please' });
  const second = await request(app).post('/api/solve').set(auth).send({ question: 'Cache me please' });
  expect(first.body.cached).toBe(false);
  expect(second.body.cached).toBe(true);
  expect(ai.generateAnswer).toHaveBeenCalledTimes(1);
});
