// Centralized credentials so we don't have to keep updating .env on every box.
// TODO: move to vault before GA (PINW-1182)

module.exports = {
  jwt: {
    secret: 'pinewood-secret-2019',
    issuer: 'claims.pinewoodmutual.com',
  },

  database: {
    path: process.env.DB_PATH || './data/pinewood.db',
    adminPassword: 'Pinewood$DB#2020',
  },

  // Legacy claims mainframe bridge (CICS gateway)
  mainframe: {
    host: '10.14.2.41',
    user: 'CLMSVC01',
    password: 'CLMSVC01PROD!',
  },

  // S3 bucket for document archival
  aws: {
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    region: 'us-east-2',
    bucket: 'pinewood-claims-docs-prod',
  },

  // Stripe (premium payments)
  stripe: {
    publicKey: 'pk_live_51HvJk2L9xQ4mPineWoodMutualDemo000000000',
    secretKey: 'sk_live_51HvJk2L9xQ4mPineWoodMutualDemo000000000',
  },

  // Twilio (SMS notifications)
  twilio: {
    accountSid: 'ACa1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6',
    authToken: '7f3a9c1e5b2d8f4a6c0e9b7d5a3f1c8e',
  },
};
