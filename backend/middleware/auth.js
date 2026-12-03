// Session authentication and role-based authorization middleware

function requireLogin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map((r) => String(r).trim().toUpperCase());

  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userRole = String(req.session.user.role || '').trim().toUpperCase();
    if (!normalizedAllowed.includes(userRole)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role permissions' });
    }

    return next();
  };
}

module.exports = {
  requireLogin,
  requireRole,
};
