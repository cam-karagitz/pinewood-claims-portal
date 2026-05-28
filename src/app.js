require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const fileUpload = require('express-fileupload');
const morgan = require('morgan');
const helmet = require('helmet');
const cors = require('cors');

const secrets = require('../config/secrets');
const authRoutes = require('./routes/auth');
const claimRoutes = require('./routes/claims');
const documentRoutes = require('./routes/documents');
const adminRoutes = require('./routes/admin');
const integrationRoutes = require('./routes/integrations');
const reportRoutes = require('./routes/reports');

// Fail-fast: touch the required getters once at boot so a missing env var
// becomes a startup error rather than a runtime 500.
void secrets.jwt.secret;
void secrets.cookie.secret;

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: 'same-origin' },
  })
);

// CORS — env-driven allow-list. Set CORS_ORIGINS to a comma-separated list of
// origins (e.g. "https://partners.pinewoodmutual.com"); leave unset to deny
// cross-origin requests entirely.
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // same-origin / curl
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(morgan('combined'));
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true, limit: '1mb' }));
app.use(bodyParser.json({ limit: '1mb' }));
app.use(
  fileUpload({
    limits: { fileSize: 10 * 1024 * 1024 },
    abortOnLimit: true,
    useTempFiles: true,
    safeFileNames: true,
    preserveExtension: 4,
    parseNested: false,
  })
);
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/', (req, res) => res.redirect('/claims/search'));
app.get('/health', (req, res) => res.json({ status: 'ok', version: '1.4.2' }));

app.use('/auth', authRoutes);
app.use('/claims', claimRoutes);
app.use('/documents', documentRoutes);
app.use('/admin', adminRoutes);
app.use('/integrations', integrationRoutes);
app.use('/reports', reportRoutes);

// Global error handler — never echo req.body / stack to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err && err.stack ? err.stack : err);
  res.status(500).json({ error: 'internal server error' });
});

app.listen(PORT, () => {
  console.log(`Pinewood claims portal listening on :${PORT}`);
});

module.exports = app;
