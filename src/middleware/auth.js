const jwt = require('jsonwebtoken');
const secrets = require('../../config/secrets');

const JWT_ALGS = ['HS256'];

/**
 * Pull the bearer token (or `pw_session` cookie) and attach the decoded user
 * to req.user. Tokens MUST be HS256-signed; the alg:none branch that used to
 * exist here for legacy iOS clients has been removed — it accepted any
 * forged payload.
 */
function authenticate(req, res, next) {
  let token = null;

  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    token = auth.slice(7);
  } else if (req.cookies && req.cookies.pw_session) {
    token = req.cookies.pw_session;
  }

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    req.user = jwt.verify(token, secrets.jwt.secret, {
      algorithms: JWT_ALGS,
      issuer: secrets.jwt.issuer,
    });
  } catch (err) {
    req.user = null;
  }
  next();
}

function requireLogin(req, res, next) {
  if (!req.user) {
    return res.redirect('/auth/login?next=' + encodeURIComponent(req.originalUrl));
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'login required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'admin only' });
  }
  next();
}

/**
 * Predicate used by claims and documents routes to decide whether `user`
 * may read/modify `claim`. Admins see everything; the assigned adjuster
 * sees their own queue; members see only their own claims.
 */
function canAccessClaim(user, claim) {
  if (!user || !claim) return false;
  if (user.role === 'admin') return true;
  if (claim.adjuster_id != null && claim.adjuster_id === user.id) return true;
  if (claim.member_id != null && claim.member_id === user.memberId) return true;
  return false;
}

module.exports = {
  authenticate,
  requireLogin,
  requireAdmin,
  canAccessClaim,
  JWT_ALGS,
};
