# Beyond the Buy

DESN31927 · Project 3 · YiFan Chen

The app connects game discovery, a personal purchase journal and a year in review. Run the Express server from the project root. See START_HERE.md for the upgrade from the December 7 build. Files in docs/starter describe the earlier prototype only.

## Run

Use Node 24 and npm ci. For a fresh setup run npm run setup, then supply credentials in .env using .env.example as the field list. Existing users can copy their private .env instead. Run npm run check, npm test and npm start. The test suite uses isolated fixtures. It does not require live credentials.

| Setting | Local value |
| --- | --- |
| Auth0 application | Regular Web Application |
| APP_BASE_URL and allowed logout URL | http://localhost:3000 |
| Allowed callback URL | http://localhost:3000/auth/callback |
| MONGODB_DB | beyond_the_buy |

Keep the same Auth0 issuer and user identity to retain access to existing entries. Keep credentials on the server. Leaving MONGODB_URI blank selects a development file store. This mode is intended for a single local Node process. It still uses Auth0.

## Service map

| Route | Purpose |
| --- | --- |
| / | Public welcome or personal overview |
| /before.html | Public CheapShark discovery and local price planner |
| /after-you-buy/ | Authenticated purchase editor and journal |
| /#wishlist, /#backlog, /#profile, /#wrapped | Personal views |
| GET /api/me | Current verified identity |
| GET /api/library | Full account collection and preferences |
| GET, PUT /api/profile | Preferences and monthly budget in minor units |
| POST /api/wishes | Add or reuse a title on the account wishlist |
| POST, DELETE /api/wishes/:id | Convert in place or remove a wish |
| GET, POST /api/purchases | Latest 50 purchases or create |
| GET, PUT, DELETE /api/purchases/:id | Read, update or delete an owned purchase |

Auth0 supplies the verified identity. The server hashes issuer and subject into an owner ID. Every personal query uses this identity. The purchases collection accepts older records with no wished flag. New wishes use wished=true and a unique partial index on ownerId and wishKey. The conversion checks ownership and the current flag in one MongoDB update. Profiles use the owner ID as the document key. A full library read powers client-side reports. A larger deployment would need pagination and server-side aggregation.

## Hosting

For a Node web service, build with npm ci and start with npm start. Use Node 24. Set NODE_ENV=production, APP_BASE_URL to the service HTTPS origin, the four AUTH0 variables, MONGODB_URI and MONGODB_DB as private environment settings. Use a fresh session secret for production. Set the production callback to the HTTPS origin followed by /auth/callback and the allowed logout URL to the HTTPS origin. Retain local URLs for development. Allow the service network in Atlas. Verify /api/health and test both accounts on the hosted app. Never commit real credentials or local data.

## Verification and credits

The build was exercised with automated Node tests, a separate local MongoDB instance, Chromium, test identities and fixture deal data. Repeat sign-in, sign-out, account switching, device sync and live price lookup on the intended environment. Verify the profile, monthly budget, wishlist conversion, hours, verdict, date and annual report. Confirm neither account sees the other account's journal.

The existing Before You Buy and After You Buy assets and code came from the supplied starter. ChatGPT assisted with the implementation, tests, interface and documentation. The Beyond hero, footer and logo were supplied by the project author for this update. The play style uses explicit rules in public/stats.mjs. No external AI receives journal content. Use the actual conversation and your own observations when documenting AI use.

- https://apidocs.cheapshark.com/ for price discovery
- https://github.com/auth0/auth0-express for the session adapter
- https://mongoosejs.com/ for persistence and validation
