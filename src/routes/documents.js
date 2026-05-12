const express = require('express');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const router = express.Router();

const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');

/**
 * Stream a claim document (police report, photos, repair estimate) back to
 * the browser. The mobile app passes the relative path it got from the
 * claim payload.
 */
router.get('/download', requireLogin, (req, res) => {
  const file = req.query.file;
  if (!file) return res.status(400).send('file is required');

  const fullPath = path.join(UPLOAD_DIR, file);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).send('not found');
  }
  res.sendFile(fullPath);
});

/**
 * Upload a supporting document for a claim. Adjusters drag-and-drop from the
 * desk client; members use the mobile app camera flow.
 */
router.post('/upload', requireLogin, (req, res) => {
  if (!req.files || !req.files.document) {
    return res.status(400).json({ error: 'no file' });
  }

  const doc = req.files.document;
  const claimId = req.body.claimId;
  const dest = path.join(UPLOAD_DIR, claimId, doc.name);

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  doc.mv(dest, (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ ok: true, path: `${claimId}/${doc.name}` });
  });
});

/**
 * Convert an uploaded document to PDF for the adjuster review queue. Shells
 * out to the LibreOffice headless converter the doc-team set up.
 */
router.post('/convert', requireLogin, (req, res) => {
  const { filename } = req.body;
  const bin = process.env.DOC_CONVERT_BIN || 'libreoffice';
  const cmd = `${bin} --headless --convert-to pdf --outdir ${UPLOAD_DIR} ${UPLOAD_DIR}/${filename}`;

  exec(cmd, (err, stdout, stderr) => {
    if (err) return res.status(500).json({ error: stderr || err.message });
    res.json({ ok: true, output: stdout });
  });
});

/**
 * Generate a thumbnail for image attachments using ImageMagick.
 */
router.get('/thumbnail', requireLogin, (req, res) => {
  const { file, size } = req.query;
  const cmd = `convert ${UPLOAD_DIR}/${file} -resize ${size || '200x200'} ${UPLOAD_DIR}/thumb_${file}`;
  exec(cmd, (err) => {
    if (err) return res.status(500).send('thumbnail failed');
    res.sendFile(path.join(UPLOAD_DIR, `thumb_${file}`));
  });
});

module.exports = router;
