'use strict';

const express = require('express');
const request = require('supertest');

// Stand-in for verifyFirebaseToken, same as the cost of living tests: only
// "valid-token" gets through.
jest.mock('../middleware/authMiddleware', () => ({
  verifyFirebaseToken: (req, res, next) => {
    const header = req.headers.authorization || '';
    if (header !== 'Bearer valid-token') {
      return res.status(401).json({ error: 'missing_token', message: 'Authorization token is required.' });
    }
    return next();
  },
}));

const createRelocationGuideRoutes = require('../routes/relocationGuideRoutes');

const GUIDES = {
  CA: {
    housing: { summary: 'Rent is high in big cities.', tips: ['Start looking early'] },
    healthcare: { summary: 'Provincial coverage.', tips: [] },
  },
};

function makeApp(once) {
  const db = { ref: jest.fn(() => ({ once })) };
  const app = express();
  app.use('/api/relocation-guides', createRelocationGuideRoutes(db));
  return { app, db };
}

describe('GET /api/relocation-guides', () => {
  test('requires a token', async () => {
    const { app } = makeApp(jest.fn());
    const res = await request(app).get('/api/relocation-guides');
    expect(res.status).toBe(401);
  });

  test('returns every guide keyed by country code', async () => {
    const { app, db } = makeApp(jest.fn().mockResolvedValue({ val: () => GUIDES }));
    const res = await request(app)
      .get('/api/relocation-guides')
      .set('Authorization', 'Bearer valid-token');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ guides: GUIDES });
    expect(db.ref).toHaveBeenCalledWith('relocationGuides');
  });

  test('returns an empty object when no guides are seeded', async () => {
    const { app } = makeApp(jest.fn().mockResolvedValue({ val: () => null }));
    const res = await request(app)
      .get('/api/relocation-guides')
      .set('Authorization', 'Bearer valid-token');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ guides: {} });
  });

  test('returns 500 when the database read fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { app } = makeApp(jest.fn().mockRejectedValue(new Error('boom')));
    const res = await request(app)
      .get('/api/relocation-guides')
      .set('Authorization', 'Bearer valid-token');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('relocation_guides_unavailable');
    console.error.mockRestore();
  });
});
