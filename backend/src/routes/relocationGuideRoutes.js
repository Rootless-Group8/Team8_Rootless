'use strict';

const express = require('express');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');

// Relocation guides live in the Realtime Database at relocationGuides/{iso2}.
// The database rules don't let browsers read that path directly, so the
// frontend gets them through here (the Admin SDK isn't bound by those rules).
// The whole set is small (four short sections per country), so one call
// returns every guide and the page only lists countries that have one.
module.exports = (db) => {
  const router = express.Router();

  router.use(verifyFirebaseToken);

  router.get('/', async (req, res) => {
    try {
      const snapshot = await db.ref('relocationGuides').once('value');
      res.status(200).json({ guides: snapshot.val() || {} });
    } catch (err) {
      console.error('Relocation guides error:', err);
      res.status(500).json({
        error: 'relocation_guides_unavailable',
        message: 'Relocation guides could not be loaded. Please try again later.',
      });
    }
  });

  return router;
};
