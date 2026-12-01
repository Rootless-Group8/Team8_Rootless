const express = require('express');
const cors = require('cors');
const userRoutes = require('./routes/userRoutes');
const profileRoutes = require('./routes/profileRoutes');
const documentRoutes = require('./routes/documentRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const reminderRoutes = require('./routes/reminderRoutes');
const checklistRoutes = require('./routes/checklistRoutes');
const deadlineRoutes = require('./deadlineRoutes');
const eligibilityRoutes = require('./eligibilityRoutes');
const costOfLivingRoutes = require('./routes/costOfLivingRoutes');
const relocationGuideRoutes = require('./routes/relocationGuideRoutes');
const lifeEventRoutes = require('./routes/lifeEventRoutes');
const lifeEventImpactRoutes = require('./routes/lifeEventImpactRoutes');
const rankingRoutes = require('./rankingRoutes');
const communityTipRoutes = require('./routes/communityTipRoutes');

function createApp({ db } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health check used by the hosting provider and the deploy pipeline. It is
  // public and never touches Firebase, so it only reports that the process is
  // up. RENDER_GIT_COMMIT is set by Render; the pipeline compares it to the
  // commit it just deployed to confirm the new version is the one serving.
  app.get('/health', (req, res) =>
    res.status(200).json({
      status: 'ok',
      commit: process.env.RENDER_GIT_COMMIT || null,
      uptimeSeconds: Math.round(process.uptime()),
    })
  );

  app.use('/api', userRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/checklist', checklistRoutes);
  // Impacts are mounted before the life event router so GET /:id doesn't
  // treat "impacts" as an event ID. Without db the rules fall back to the
  // default processing time.
  app.use('/api/life-events/impacts', lifeEventImpactRoutes(db));
  app.use('/api/life-events', lifeEventRoutes);
  app.use('/api/community-tips', communityTipRoutes);
  if (db) app.use('/api/deadlines', deadlineRoutes(db));

  if (db) {
    // Matching Engine v2 (ranked results). Mounted before v1 so /v2 isn't
    // swallowed by the v1 router; v1 stays unchanged at /api/eligibility.
    app.use('/api/eligibility/v2', rankingRoutes(db));
    app.use('/api/eligibility', eligibilityRoutes(db));
  }
  if (db) app.use('/api/cost-of-living', costOfLivingRoutes(db));
  if (db) app.use('/api/relocation-guides', relocationGuideRoutes(db));

  // Central error handler - never leak stack traces or internals to clients.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'internal_error', message: 'Something went wrong.' });
  });

  return app;
}

module.exports = { createApp };
