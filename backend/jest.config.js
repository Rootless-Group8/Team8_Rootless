module.exports = {
  testEnvironment: 'node',
  // The scraper is its own package with its own dependencies and tests
  // (npm test in backend/scraper, run by the Visa Scraper workflow).
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/scraper/'],
};
