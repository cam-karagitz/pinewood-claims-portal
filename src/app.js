require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const fileUpload = require('express-fileupload');
const morgan = require('morgan');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const secrets = require('../config/secrets');

const authRoutes = require('./routes/auth');
const claimRoutes = require('./routes/claims');
const documentRoutes = require('./routes/documents');
const adminRoutes = require('./routes/admin');
const integrationRoutes = require('./routes/integrations');
const reportRoutes = require('./routes/reports');

// Fail fast at startup if required secrets are not configured.
void secrets.jwt.secret;
void secrets.cookies.secret;

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Trust a single front-end proxy (rate-limit IPs come from X-Forwarded-For).
app.set('trust proxy', 1);

app.use(helmet());

// CORS — explicit allowlist driven by CORS_ORIGINS. Credentials are only
// enabled when at least one origin is configured.
const corsOptions = secrets.cors.origins.length
  ? {
      origin: secrets.cors.origins,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }
  : { origin: false };
app.use(cors(corsOptions));

app.use(morgan('combined'));
app.use(cookieParser(secrets.cookies.secret));
app.use(bodyParser.urlencoded({ extended: true, limit: '1mb' }));
app.use(bodyParser.json({ limit: '1mb' }));
app.use(
  fileUpload({
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MiB
    abortOnLimit: true,
    safeFileNames: true,
    preserveExtension: 4,
    parseNested: false,
    useTempFiles: true,
    tempFileDir: process.env.UPLOAD_TMP_DIR || path.join(__dirname, '..', 'uploads', '.tmp'),
  })
);
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/', (req, res) => res.redirect('/claims/search'));
app.get('/health', (req, res) => res.json({ status: 'ok', version: '1.4.2' }));

// Throttle auth endpoints to slow down credential-stuffing / token-guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/auth', authLimiter, authRoutes);

app.use('/claims', claimRoutes);
app.use('/documents', documentRoutes);
app.use('/admin', adminRoutes);
app.use('/integrations', integrationRoutes);
app.use('/reports', reportRoutes);

// Global error handler — log details server-side, return a generic message.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[unhandled]', err && err.stack ? err.stack : err);
  res.status(500).json({ error: 'internal server error' });
});

app.listen(PORT, () => {
  console.log(`Pinewood claims portal listening on :${PORT}`);
});

module.exports = app;
