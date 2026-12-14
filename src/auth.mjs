import { Router } from 'express';
import { createHash } from 'node:crypto';
import { createAuth0 } from '@auth0/auth0-express';

// Identity comes only from the Auth0 SDK's verified session. Never from a form,
// an email address, a request header or a user-controlled ownerId field.
export function ownerIdFor(issuer, subject) {
  return createHash('sha256').update(`${issuer}\0${subject}`).digest('hex');
}

export function createAuthenticationMiddleware(config) {
  const router = Router();
  router.use((req, res, next) => {
    if (req.path.startsWith('/auth/')) res.set('Cache-Control', 'no-store');
    next();
  });
  // Auth0's official Express SDK handles authorization code exchange, state,
  // token verification, encrypted HttpOnly cookies and login/logout routes.
  // Reference: https://github.com/auth0/auth0-express/tree/main/packages/auth0-express
  router.use(createAuth0({
    domain: config.domain,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    appBaseUrl: config.baseUrl,
    sessionSecret: config.sessionSecret,
    sessionConfiguration: {
      rolling: true,
      absoluteDuration: 8 * 60 * 60,
      inactivityDuration: 60 * 60,
      cookie: { httpOnly: true, sameSite: 'lax', secure: config.baseUrl.startsWith('https://') },
    },
  }));
  router.use(async (req, res, next) => {
    try {
      const user = await req.auth0.client.getUser();
      req.account = user && typeof user.sub === 'string' && user.sub.length ? {
        id: ownerIdFor(config.issuer, user.sub),
        name: typeof user.name === 'string' ? user.name : '',
        email: typeof user.email === 'string' ? user.email : '',
      } : null;
      next();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
