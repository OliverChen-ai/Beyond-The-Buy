# Project 3 development checkpoint

**Date:** December 7, 2026  
**Student:** YiFan Chen  
**Working title:** Beyond the Buy

This is a record of the assistant-assisted first implementation and a plan for the student's next work. It does not invent interviews, feedback, classroom participation or completed live tests.

## Starting point

Two uploaded code packages were compared. The integrated After You Buy project already contained the P1 runtime scripts and image assets. The independent P1 version had the same JavaScript and assets. Its HTML differed only by the two navigation links added in the integrated version, and its CSS differed by one blank line.

The P2 server used one shared password. Its signed session contained no account identity. Purchase records had no owner field. The API listed the shared collection and changed records by their record ID alone. The README still described an earlier stage and did not fully match that code.

That gap supplied the Project 3 use case: a returning player should see and manage only their own purchase journal.

## Decisions made in this checkpoint

| Decision | Reason | Evidence to retain |
| --- | --- | --- |
| Extend the integrated P2 project | It already contains both experiences and their approved visuals | Comparison of supplied ZIP files |
| Use the official Auth0 Express SDK | Auth0 handles account login while Express keeps the existing API | SDK source and configuration |
| Derive identity from issuer and subject | A display name or email is not the stable ownership key | `src/auth.mjs` |
| Put owner filtering in every API operation | A visitor can send requests outside the page buttons | `src/app.mjs`, `src/purchases.mjs` |
| Start a separate P3 database | Existing P2 records do not have a known owner | `MONGODB_DB=beyond_the_buy` |
| Keep the existing forms and illustrations | The new learning goal is identity and private data | Original and updated pages |
| Test two identities before adding community features | The core use case depends on data isolation | Offline tests and later real-account evidence |

## What the first code changes teach

Authentication and authorization solve different problems. Auth0 answers which account is signed in. The purchase API still has to decide whether that account can use a particular record.

The ownership filter must appear on a direct record request as well as on the list. Otherwise a page could hide another person's record while the backend still accepts an edit to its ID. Returning 404 for another owner's record avoids exposing that record's existence through the ordinary API.

Account switching introduces a second problem. A form opened under A can remain on screen after another tab signs in as B. This version compares the page's expected account with the current server session before saving, and it clears old page state when the account changes.

## What has and has not been observed

Automated tests have exercised fictional test identities, local HTTP routes and temporary files. The real Auth0 adapter has been checked for unauthenticated and spoofed requests. These are assistant-run code checks.

Real login with the student's Auth0 tenant, persistence in Atlas, two live accounts and deployment have not yet been observed. The student needs to run these and retain screenshots or request logs before describing them as achieved results.

## Research and process work still to do

The brief calls for research that changes design decisions, not only implementation. Compare account, empty-journal and return-visit patterns in relevant existing products. Record the actual source, observation and resulting choice. Do not claim this product comparison has already happened.

The architecture notes include a user flow, a system map and a data model. These address three system design concerns in the rubric. They should be reviewed and revised as the real flow is tested.

The final process document should explain the student's intent, AI approach, selected prompts, decisions, technical problems, test evidence and reflection. More than 25 slides needs instructor approval. The final presentation is at most five minutes and should teach a learning point. The difference between logging in and checking record ownership is one possible topic. [Course brief, pp. 1–4.]

Check-ins and knowledge sharing carry marks. Their content must come from actual conversations and posts. This checkpoint does not claim any were sent.

## AI contribution record

ChatGPT inspected the uploaded code, compared the two projects, checked the course brief, consulted official Auth0 and OWASP documentation, generated the first integration, wrote tests and prepared setup notes. The student still needs to inspect the source, configure their accounts, run the live checks and explain their own understanding.

## References

1. DESN31927. *Fall 2026 Project 3*. Supplied course brief and rubric, pp. 1–4.
2. DESN31927 course resource. *An Evolution of Use Cases*, p. 1.
3. Auth0. Official Express SDK. https://github.com/auth0/auth0-express/tree/main/packages/auth0-express . Accessed December 7, 2026.
4. OWASP. Authorization Cheat Sheet. https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html . Accessed December 7, 2026.
