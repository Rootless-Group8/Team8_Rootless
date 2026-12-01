// Tourist entry rule for a passport -> destination pair, read from
// requirements/{passport}/{destination}. That is the same RTDB path the
// Visa Explorer and the checklist use, so every feature agrees on the
// rule. Returns null when the pair has no data (we only seed US and CA
// passports).
async function getEntryRule(db, passport, destination) {
  const snap = await db.ref(`requirements/${passport}/${destination}`).once('value');
  const rule = snap.val();
  if (!rule) return null;

  return {
    requirementType: rule.requirementType || null,
    maxStayDays: rule.maxStayDays ?? null,
    maxStayRaw: rule.maxStayRaw || null,
    notes: rule.notes || '',
    sourceUrl: rule.sourceUrl || null,
    lastVerifiedAt: rule.lastVerifiedAt ?? null,
  };
}

module.exports = { getEntryRule };
