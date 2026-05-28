// Centralized credentials. Real values live in environment variables
// (loaded from .env via dotenv at boot). Property getters keep this from
// blowing up at require time for scripts that don't need every secret;
// app.js triggers fail-fast at boot by reading the required getters once.

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} environment variable is required`);
  }
  return value;
}

module.exports = {
  jwt: {
    get secret() {
      return required('JWT_SECRET');
    },
    issuer: process.env.JWT_ISSUER || 'claims.pinewoodmutual.com',
  },

  database: {
    path: process.env.DB_PATH || './data/pinewood.db',
    get adminPassword() {
      return required('DB_ADMIN_PASSWORD');
    },
  },

  // Legacy claims mainframe bridge (CICS gateway)
  mainframe: {
    host: process.env.MAINFRAME_HOST || '10.14.2.41',
    get user() {
      return required('MAINFRAME_USER');
    },
    get password() {
      return required('MAINFRAME_PASSWORD');
    },
  },

  // S3 bucket for document archival
  aws: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION || 'us-east-2',
    bucket: process.env.S3_BUCKET || 'pinewood-claims-docs-prod',
  },

  // Stripe (premium payments)
  stripe: {
    publicKey: process.env.STRIPE_PUBLIC_KEY,
    secretKey: process.env.STRIPE_SECRET_KEY,
  },

  // Twilio (SMS notifications)
  twilio: {
    get accountSid() {
      return required('TWILIO_ACCOUNT_SID');
    },
    get authToken() {
      return required('TWILIO_AUTH_TOKEN');
    },
  },

  cookie: {
    get secret() {
      return required('COOKIE_SECRET');
    },
  },
};
