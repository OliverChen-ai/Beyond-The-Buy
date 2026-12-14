# Verification record

**Date:** December 7, 2026  
**Build:** Beyond the Buy 0.3.0  
**Run by:** ChatGPT in an isolated development workspace  
**Runtime:** Node.js 24.22.3

## Automated suite

`npm run check` passed syntax checks for the entry point, authentication, configuration, API, storage and frontend JavaScript.

`npm test` completed with **19 tests passed, 0 failed, 0 skipped**.

| Group | Tests | Result |
| --- | --- | --- |
| Configuration and real SDK signed-out boundary | 6 | Pass |
| Purchase API, ownership and real local file persistence | 13 | Pass |

The purchase tests cover own-account CRUD, foreign-record denial, owner spoofing, stale-account requests, signed-out denial, nullable rating, invalid input, origin checks, body parsing, persistence after reopening storage, concurrent writes, write failure recovery and the newest-50 limit.

The SDK test uses the installed official Auth0 middleware with fictional configuration. It verifies that an anonymous request, fabricated identity headers and the old demo cookie do not become an authenticated account. An outgoing-network guard confirmed zero identity-provider requests in that test. This does not test a successful Auth0 login.

## Entry-point smoke check

The real `server.mjs` was started locally using fictional Auth0 settings and an empty local store. No identity-provider login endpoint was requested.

| Request | Observed status |
| --- | --- |
| Public homepage | 200 |
| `/api/health` | 200, `access: personal-accounts` |
| `/api/me` without a session | 401 |
| `/api/purchases` without a session | 401 |
| Private journal without a session | 303 to sign in |
| Encoded private-page path without a session | 303 to sign in |

## Frontend behavior

The actual frontend scripts were executed in an isolated jsdom harness with simulated responses. Eight behavior checks passed:

1. Account verification precedes loading records and requests carry the expected identity.
2. A switch from account A to B removes A's records and draft input.
3. Rechecking the same account preserves an unfinished creation form.
4. A 401 clears records, statistics, dialogs and inputs, then disables writes.
5. A delayed response for A cannot overwrite B's journal.
6. A mismatched response identity cannot display its records.
7. A restored cached page clears personal data before checking the account.
8. Signing out clears personal content before navigation.

These checks use a DOM simulation, not a rendered browser. They are separate from the 19-test Node suite. They do not establish layout quality or successful real login.

## Still pending

- Successful login and logout with the owner's Auth0 tenant.
- Real A/B browser accounts and direct cross-owner requests.
- MongoDB Atlas CRUD and persistence checked in Compass.
- Public deployment, HTTPS and proxy configuration.
- Desktop and phone layout inspection, keyboard interaction and a broader accessibility review.

Rendered-browser checks could not run in this workspace because the Chromium executable was unavailable and the standard download returned an unavailable response. No screenshots or visual pass claims were produced.

No existing P2 service, GitHub repository or Atlas records were changed by this work.
