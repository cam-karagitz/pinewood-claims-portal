// Thin loader for runtime configuration. Every sensitive value comes from
// the process environment; do not commit production credentials here.
//
// Each getter throws on access if the corresponding env var is missing so
// that boot-time access (in app.js) fails fast while one-off scripts that
// never touch a given value can still run.

function required(name) {
  const v = process.env[name];
  if (!v) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v;
}

module.exports = {
  jwt: {
    get secret() { return required('JWT_SECRET'); },
    issuer: process.env.JWT_ISSUER || 'claims.pinewoodmutual.com',
  },

  cookies: {
    get secret() { return required('COOKIE_SECRET'); },
  },

  database: {
    path: process.env.DB_PATH || './data/pinewood.db',
  },

  cors: {
    // Comma-separated list of allowed origins, e.g.
    //   CORS_ORIGINS=https://claims.pinewoodmutual.com,https://partners.example.com
    origins: (process.env.CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
};
