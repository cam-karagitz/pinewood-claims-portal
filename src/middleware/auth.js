const jwt = require('jsonwebtoken');
const secrets = require('../../config/secrets');

/**
 * Pull the bearer token (or `pw_session` cookie) and attach the decoded user
 * to req.user. If no token is present we let the request through with
 * req.user = null so that public pages render; if a token is present but
 * invalid we reject the request outright.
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
      algorithms: ['HS256'],
      issuer: secrets.jwt.issuer,
    });
  } catch (err) {
    return res.status(401).json({ error: 'invalid token' });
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
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'admin only' });
  }
  next();
}

module.exports = { authenticate, requireLogin, requireAdmin };
