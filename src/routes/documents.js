const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const router = express.Router();

const { queryOne } = require('../db');
const {
  authenticate,
  requireLogin,
  canAccessClaim,
} = require('../middleware/auth');

router.use(authenticate);

const UPLOAD_DIR = path.resolve(
  process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads')
);

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'text/plain',
]);

const ALLOWED_EXT = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.txt',
  '.doc',
  '.docx',
]);

const SAFE_BASENAME_RE = /^[A-Za-z0-9._-]+$/;

function isClaimIdValid(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) {
    return false;
  }
  return /^[A-Za-z0-9_-]+$/.test(value);
}

function resolveUnderUpload(...segments) {
  const candidate = path.resolve(UPLOAD_DIR, ...segments);
  if (
    candidate !== UPLOAD_DIR &&
    !candidate.startsWith(UPLOAD_DIR + path.sep)
  ) {
    return null;
  }
  return candidate;
}

/**
 * Stream a claim document back to the browser. The file param is `<claimId>/<basename>`.
 */
router.get('/download', requireLogin, (req, res) => {
  const fileParam = req.query.file;
  if (typeof fileParam !== 'string' || !fileParam) {
    return res.status(400).send('file is required');
  }
  if (fileParam.includes('\0')) return res.status(400).send('invalid file');

  const parts = fileParam.split('/');
  if (parts.length !== 2) return res.status(400).send('invalid file');
  const [claimId, basename] = parts;
  if (!isClaimIdValid(claimId) || !SAFE_BASENAME_RE.test(basename)) {
    return res.status(400).send('invalid file');
  }

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [
    Number.parseInt(claimId, 10),
  ]);
  if (!claim) return res.status(404).send('not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  const fullPath = resolveUnderUpload(claimId, basename);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return res.status(404).send('not found');
  }

  // Force a download, never an inline render — stops stored-XSS via uploaded HTML/SVG.
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${basename.replace(/"/g, '')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(fullPath);
});

/**
 * Upload a supporting document for a claim.
 */
router.post('/upload', requireLogin, (req, res) => {
  if (!req.files || !req.files.document) {
    return res.status(400).json({ error: 'no file' });
  }

  const doc = req.files.document;
  const claimId = req.body.claimId;
  if (!isClaimIdValid(claimId)) {
    return res.status(400).json({ error: 'invalid claimId' });
  }

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [
    Number.parseInt(claimId, 10),
  ]);
  if (!claim) return res.status(404).json({ error: 'claim not found' });
  if (!canAccessClaim(req.user, claim))
    return res.status(403).json({ error: 'forbidden' });

  if (doc.mimetype && !ALLOWED_MIME.has(doc.mimetype)) {
    return res.status(415).json({ error: 'unsupported media type' });
  }

  const ext = path.extname(doc.name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return res.status(415).json({ error: 'unsupported file extension' });
  }

  const safeBasename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  const dest = resolveUnderUpload(claimId, safeBasename);
  if (!dest) return res.status(400).json({ error: 'invalid path' });

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  doc.mv(dest, (err) => {
    if (err) return res.status(500).json({ error: 'upload failed' });
    res.json({ ok: true, path: `${claimId}/${safeBasename}` });
  });
});

/**
 * Convert an uploaded document to PDF using LibreOffice headless.
 */
router.post('/convert', requireLogin, (req, res) => {
  const filename = req.body.filename;
  if (typeof filename !== 'string' || !SAFE_BASENAME_RE.test(filename)) {
    return res.status(400).json({ error: 'invalid filename' });
  }
  const source = resolveUnderUpload(filename);
  if (!source || !fs.existsSync(source)) {
    return res.status(404).json({ error: 'not found' });
  }

  const bin = process.env.DOC_CONVERT_BIN || 'libreoffice';
  execFile(
    bin,
    ['--headless', '--convert-to', 'pdf', '--outdir', UPLOAD_DIR, source],
    { timeout: 30_000 },
    (err, stdout, stderr) => {
      if (err) return res.status(500).json({ error: 'conversion failed' });
      res.json({ ok: true, output: String(stdout).slice(0, 4096) });
    }
  );
});

/**
 * Generate a thumbnail for image attachments using ImageMagick.
 */
router.get('/thumbnail', requireLogin, (req, res) => {
  const file = req.query.file;
  const size = req.query.size || '200x200';
  if (typeof file !== 'string' || !SAFE_BASENAME_RE.test(file)) {
    return res.status(400).send('invalid file');
  }
  if (typeof size !== 'string' || !/^\d{1,4}x\d{1,4}$/.test(size)) {
    return res.status(400).send('invalid size');
  }
  const source = resolveUnderUpload(file);
  const thumb = resolveUnderUpload(`thumb_${file}`);
  if (!source || !thumb || !fs.existsSync(source)) {
    return res.status(404).send('not found');
  }

  execFile(
    'convert',
    [source, '-resize', size, thumb],
    { timeout: 15_000 },
    (err) => {
      if (err) return res.status(500).send('thumbnail failed');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(thumb);
    }
  );
});

module.exports = router;
