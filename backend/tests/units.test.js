process.env.JWT_SECRET = 'x'.repeat(40);
const { detectDomain, trimHistory, buildContents, computeConfidence } = require('../services/aiService');
const { chunkText, cosine } = require('../services/ragService');
const { MemoryCache, cacheKey } = require('../services/cache');

describe('detectDomain', () => {
  test('explicit selection wins', () => expect(detectDomain('anything', 'Health')).toBe('health'));
  test('matches whole words only ("apple" is not "app")', () => {
    expect(detectDomain('I ate an apple today')).toBe('general productivity');
    expect(detectDomain('my react app has a bug')).toBe('technology');
  });
  test('picks the domain with most hits', () => {
    expect(detectDomain('soil and crop yield for my farm, also an app')).toBe('agriculture');
  });
  test('"water" alone no longer forces agriculture', () => expect(detectDomain('how much water should I drink')).toBe('general productivity'));
});

describe('trimHistory / buildContents', () => {
  test('keeps last 10 messages and maps roles', () => {
    const h = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'ai' : 'user', content: i % 2 ? { summary: 's' + i } : 'q' + i }));
    const t = trimHistory(h);
    expect(t).toHaveLength(10);
    expect(t[0].role).toBe('user');
    expect(t.some((m) => m.role === 'model')).toBe(true);
  });
  test('truncates long messages', () => expect(trimHistory([{ role: 'user', content: 'a'.repeat(9000) }])[0].text).toHaveLength(4000));
  test('adds context block and image part to the final user turn', () => {
    const c = buildContents({ problem: 'q', history: [], photo: { buffer: Buffer.from('x'), mimetype: 'image/png' }, context: [{ docName: 'a.pdf', text: 'hello' }] });
    const last = c[c.length - 1];
    expect(last.parts[0].text).toContain('<context>');
    expect(last.parts[0].text).toContain('[1] (a.pdf)');
    expect(last.parts[1].inlineData.mimeType).toBe('image/png');
  });
});

describe('confidence', () => {
  test('null without sources, real mean with sources', () => {
    expect(computeConfidence([])).toBeNull();
    expect(computeConfidence([{ score: 0.8 }, { score: 0.6 }])).toBe(0.7);
  });
});

describe('RAG helpers', () => {
  test('chunkText respects size and overlaps', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ` + 'word '.repeat(40)).join('\n\n');
    const chunks = chunkText(text, 500, 80);
    expect(chunks.length).toBeGreaterThan(5);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(500 + 80 + 4));
  });
  test('chunkText handles empty and one giant paragraph', () => {
    expect(chunkText('   ')).toEqual([]);
    const big = chunkText('x'.repeat(5000), 1000, 100);
    expect(big.length).toBeGreaterThanOrEqual(5);
  });
  test('cosine', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
});

describe('MemoryCache', () => {
  test('stores, expires and evicts LRU', async () => {
    const c = new MemoryCache({ max: 2, ttlMs: 50 });
    await c.set('a', 1); await c.set('b', 2);
    await c.get('a');            // a is now most recent
    await c.set('c', 3);         // evicts b
    expect(await c.get('b')).toBeNull();
    expect(await c.get('a')).toBe(1);
    await new Promise((r) => setTimeout(r, 70));
    expect(await c.get('a')).toBeNull();
  });
  test('cacheKey is stable', () => expect(cacheKey(['a', 1])).toBe(cacheKey(['a', 1])));
});
