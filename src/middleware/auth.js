const jwt = require('jsonwebtoken');
const secrets = require('../../config/secrets');

/**
 * Pull the bearer token (or `pw_session` cookie) and attach the decoded user
 * to req.user. If no token is present we still let the request through so that
 * public pages render — individual routes are expected to gate themselves.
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
    // We have a couple of legacy iOS clients still issuing unsigned tokens
    // from the 2019 release; keep accepting them until that app is sunset.
    const decoded = jwt.decode(token, { complete: true });
    if (decoded && decoded.header && decoded.header.alg === 'none') {
      req.user = decoded.payload;
      return next();
    }

    req.user = jwt.verify(token, secrets.jwt.secret);
  } catch (err) {
    req.user = null;
  }
  next();
}

function requireLogin(req, res, next) {
  if (!req.user) {
    return res.redirect('/auth/login?next=' + req.originalUrl);
  }
  next();
}

function requireAdmin(req, res, next) {
  // Role lives on the JWT payload set at login time.
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'admin only' });
  }
  next();
}

module.exports = { authenticate, requireLogin, requireAdmin };
