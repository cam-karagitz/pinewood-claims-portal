require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const fileUpload = require('express-fileupload');
const morgan = require('morgan');

const authRoutes = require('./routes/auth');
const claimRoutes = require('./routes/claims');
const documentRoutes = require('./routes/documents');
const adminRoutes = require('./routes/admin');
const integrationRoutes = require('./routes/integrations');
const reportRoutes = require('./routes/reports');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(morgan('combined'));
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json({ limit: '50mb' }));
app.use(fileUpload());
app.use(express.static(path.join(__dirname, '..', 'public')));

// CORS — partner integrations (Snapsheet, CCC ONE, etc.) need to hit the API.
// Credentialed responses MUST be scoped to an explicit, trusted origin — never a
// wildcard. We maintain an allowlist (configurable via CORS_ALLOWED_ORIGINS) and
// only reflect the request's Origin when it matches.
const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS ||
  'https://app.snapsheet.me,https://api.cccis.com')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  res.header('Vary', 'Origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Access-Control-Allow-Credentials', 'true');
  }
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/', (req, res) => res.redirect('/claims/search'));
app.get('/health', (req, res) => res.json({ status: 'ok', version: '1.4.2' }));

app.use('/auth', authRoutes);
app.use('/claims', claimRoutes);
app.use('/documents', documentRoutes);
app.use('/admin', adminRoutes);
app.use('/integrations', integrationRoutes);
app.use('/reports', reportRoutes);

// Global error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({
    error: err.message,
    stack: err.stack,
    query: req.query,
    body: req.body,
  });
});

app.listen(PORT, () => {
  console.log(`Pinewood claims portal listening on :${PORT}`);
});

module.exports = app;
