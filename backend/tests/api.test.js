process.env.JWT_SECRET = 'x'.repeat(40);
process.env.GOOGLE_CLIENT_ID = 'test-client';

jest.mock('../models/Query');
jest.mock('../models/User');
jest.mock('../models/Chunk');

const request = require('supertest');
const jwt = require('jsonwebtoken');
const Query = require('../models/Query');
const User = require('../models/User');
const { createApp } = require('../app');

const app = createApp();
const token = (email = 'a@b.com', id = '64b7f0c2a1b2c3d4e5f60789') => jwt.sign({ email }, process.env.JWT_SECRET, { subject: id, expiresIn: '1h' });

describe('auth guard', () => {
  test('health is public', async () => expect((await request(app).get('/health')).status).toBe(200));
  test('history without token -> 401', async () => expect((await request(app).get('/api/history')).status).toBe(401));
  test('garbage token -> 401', async () => expect((await request(app).get('/api/history').set('Authorization', 'Bearer nope')).status).toBe(401));
  test('token signed with another secret -> 401', async () => {
    const bad = jwt.sign({ email: 'a@b.com' }, 'y'.repeat(40), { subject: '1' });
    expect((await request(app).get('/api/history').set('Authorization', `Bearer ${bad}`)).status).toBe(401);
  });
  test('old email-in-URL history route no longer exists', async () => {
    expect((await request(app).get('/api/history/victim@x.com').set('Authorization', `Bearer ${token()}`)).status).toBe(404);
  });
});

describe('validation', () => {
  test('register rejects weak input', async () => {
    const r = await request(app).post('/auth/register').send({ name: '', email: 'nope', password: '1' });
    expect(r.status).toBe(400);
  });
  test('google-login requires a credential (no more trusting client-sent email)', async () => {
    const r = await request(app).post('/auth/google-login').send({ email: 'victim@x.com', name: 'x', googleId: '1' });
    expect(r.status).toBe(400);
  });
  test('google-login rejects a forged credential', async () => {
    const r = await request(app).post('/auth/google-login').send({ credential: 'a'.repeat(50) });
    expect(r.status).toBe(401);
  });
  test('login never returns password hash', async () => {
    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Passw0rd!', 4);
    User.findOne.mockReturnValue({ select: () => Promise.resolve({ _id: '64b7f0c2a1b2c3d4e5f60789', email: 'a@b.com', name: 'A', password: hash }) });
    const r = await request(app).post('/auth/login').send({ email: 'a@b.com', password: 'Passw0rd!' });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect(JSON.stringify(r.body)).not.toContain(hash);
  });
});

describe('ownership', () => {
  test("another user's chat is not found, and the query is scoped by email", async () => {
    Query.findOne.mockReturnValue({ lean: () => Promise.resolve(null) });
    const id = '64b7f0c2a1b2c3d4e5f60111';
    const r = await request(app).get(`/api/chats/${id}`).set('Authorization', `Bearer ${token('mallory@x.com')}`);
    expect(r.status).toBe(404);
    expect(Query.findOne).toHaveBeenCalledWith({ _id: id, userEmail: 'mallory@x.com' });
  });
  test('history is scoped to the token email', async () => {
    const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: () => Promise.resolve([]) };
    Query.find.mockReturnValue(chain);
    await request(app).get('/api/history').set('Authorization', `Bearer ${token('me@x.com')}`);
    expect(Query.find).toHaveBeenCalledWith({ userEmail: 'me@x.com' });
  });
  test('solve rejects empty request and bad image type', async () => {
    const auth = { Authorization: `Bearer ${token()}` };
    expect((await request(app).post('/api/solve').set(auth).send({})).status).toBe(400);
    const r = await request(app).post('/api/solve').set(auth).attach('photo', Buffer.from('x'), { filename: 'a.exe', contentType: 'application/x-msdownload' });
    expect(r.status).toBe(400);
  });
});
