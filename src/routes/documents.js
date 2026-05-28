const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const router = express.Router();

const { queryOne } = require('../db');
const { authenticate, requireLogin } = require('../middleware/auth');

router.use(authenticate);

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads'));

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const CONVERTIBLE_EXTS = new Set(['.doc', '.docx', '.odt', '.rtf', '.txt']);
const THUMBNAIL_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const THUMBNAIL_SIZES = new Set(['100x100', '200x200', '400x400']);

function canAccessClaim(user, claim) {
  if (!user || !claim) return false;
  if (user.role === 'admin') return true;
  if (claim.adjuster_id != null && claim.adjuster_id === user.id) return true;
  if (user.memberId && claim.member_id === user.memberId) return true;
  return false;
}

/**
 * Resolve a relative path inside UPLOAD_DIR, refusing absolute paths,
 * null bytes, separators, or traversal segments.
 */
function safeResolveUnderUpload(rel) {
  if (typeof rel !== 'string' || !rel) return null;
  if (rel.includes('\u0000')) return null;
  // Allow at most "<claimId>/<file>" or "<file>".
  const norm = path.posix.normalize(rel);
  if (norm.startsWith('/') || norm.startsWith('..') || norm.includes('\\')) return null;
  const resolved = path.resolve(UPLOAD_DIR, norm);
  const rel2 = path.relative(UPLOAD_DIR, resolved);
  if (rel2.startsWith('..') || path.isAbsolute(rel2)) return null;
  return resolved;
}

/**
 * Stream a claim document back to the browser. The mobile app passes the
 * relative path it got from the claim payload.
 */
router.get('/download', requireLogin, (req, res) => {
  const file = req.query.file;
  const fullPath = safeResolveUnderUpload(file);
  if (!fullPath) return res.status(400).send('file is required');

  // Caller must own the parent claim. The relative path starts with the
  // claimId we wrote at upload time.
  const parts = path.relative(UPLOAD_DIR, fullPath).split(path.sep);
  const claimId = parseInt(parts[0], 10);
  if (Number.isInteger(claimId) && claimId > 0) {
    const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [claimId]);
    if (!claim) return res.status(404).send('not found');
    if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');
  } else {
    return res.status(400).send('file is required');
  }

  if (!fs.existsSync(fullPath)) {
    return res.status(404).send('not found');
  }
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
  const claimId = parseInt(req.body.claimId, 10);
  if (!Number.isInteger(claimId) || claimId < 1) {
    return res.status(400).json({ error: 'invalid claimId' });
  }

  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [claimId]);
  if (!claim) return res.status(404).json({ error: 'not found' });
  if (!canAccessClaim(req.user, claim)) return res.status(403).json({ error: 'forbidden' });

  const ext = MIME_TO_EXT[doc.mimetype];
  if (!ext) return res.status(415).json({ error: 'unsupported file type' });

  const filename = crypto.randomUUID() + ext;
  const dest = path.resolve(UPLOAD_DIR, String(claimId), filename);
  const rel = path.relative(UPLOAD_DIR, dest);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return res.status(400).json({ error: 'invalid destination' });
  }

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  doc.mv(dest, (err) => {
    if (err) {
      console.error('[documents] mv failed', err);
      return res.status(500).json({ error: 'upload failed' });
    }
    res.json({ ok: true, path: `${claimId}/${filename}` });
  });
});

/**
 * Convert an uploaded document to PDF for the adjuster review queue.
 */
router.post('/convert', requireLogin, (req, res) => {
  const fullPath = safeResolveUnderUpload(req.body.filename);
  if (!fullPath) return res.status(400).json({ error: 'invalid filename' });

  const ext = path.extname(fullPath).toLowerCase();
  if (!CONVERTIBLE_EXTS.has(ext)) {
    return res.status(415).json({ error: 'unsupported file type' });
  }

  const parts = path.relative(UPLOAD_DIR, fullPath).split(path.sep);
  const claimId = parseInt(parts[0], 10);
  if (!Number.isInteger(claimId) || claimId < 1) {
    return res.status(400).json({ error: 'invalid filename' });
  }
  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [claimId]);
  if (!claim) return res.status(404).json({ error: 'not found' });
  if (!canAccessClaim(req.user, claim)) return res.status(403).json({ error: 'forbidden' });

  const bin = process.env.DOC_CONVERT_BIN || 'libreoffice';
  execFile(
    bin,
    ['--headless', '--convert-to', 'pdf', '--outdir', path.dirname(fullPath), fullPath],
    { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
    (err, stdout) => {
      if (err) {
        console.error('[documents] convert failed', err);
        return res.status(500).json({ error: 'convert failed' });
      }
      res.json({ ok: true, output: stdout });
    }
  );
});

/**
 * Generate a thumbnail for image attachments using ImageMagick.
 */
router.get('/thumbnail', requireLogin, (req, res) => {
  const fullPath = safeResolveUnderUpload(req.query.file);
  if (!fullPath) return res.status(400).send('invalid file');

  const ext = path.extname(fullPath).toLowerCase();
  if (!THUMBNAIL_EXTS.has(ext)) {
    return res.status(415).send('unsupported file type');
  }

  const size = typeof req.query.size === 'string' ? req.query.size : '200x200';
  if (!THUMBNAIL_SIZES.has(size)) {
    return res.status(400).send('invalid size');
  }

  const parts = path.relative(UPLOAD_DIR, fullPath).split(path.sep);
  const claimId = parseInt(parts[0], 10);
  if (!Number.isInteger(claimId) || claimId < 1) {
    return res.status(400).send('invalid file');
  }
  const claim = queryOne(`SELECT * FROM claims WHERE id = ?`, [claimId]);
  if (!claim) return res.status(404).send('not found');
  if (!canAccessClaim(req.user, claim)) return res.status(403).send('forbidden');

  const dir = path.dirname(fullPath);
  const base = path.basename(fullPath);
  const thumbPath = path.resolve(dir, `thumb_${base}`);
  // Confirm the destination also stays under UPLOAD_DIR.
  if (path.relative(UPLOAD_DIR, thumbPath).startsWith('..')) {
    return res.status(400).send('invalid file');
  }

  execFile(
    'convert',
    [fullPath, '-resize', size, thumbPath],
    { timeout: 30_000, maxBuffer: 1024 * 1024 },
    (err) => {
      if (err) {
        console.error('[documents] thumbnail failed', err);
        return res.status(500).send('thumbnail failed');
      }
      res.sendFile(thumbPath);
    }
  );
});

module.exports = router;
