# How the personal journal works

## The new use case

A player signs in, saves a game purchase and returns later to reflect. The server must keep that player's records separate from every other account. The P2 shared password could limit entry to the demo, but it did not identify a record's owner.

The course brief explicitly allows extending previous projects. Its Database or API + Backend Library option gives Auth0 or Better Auth as an example for login and personal data. This project uses that route. [Course brief, pp. 1–2.]

## 1. User flow

```mermaid
flowchart TD
    Visit["Open the journal"] --> Session{"Signed in?"}
    Session -->|No| Login["Auth0 login"]
    Login --> Session
    Session -->|Yes| Journal["See my records"]
    Journal --> Add["Add a purchase"]
    Journal --> Reflect["Edit progress and reflection"]
    Add --> Save["Save with my owner ID"]
    Reflect --> Check{"Does this record belong to me?"}
    Check -->|Yes| Save
    Check -->|No| Reject["Return 404"]
    Save --> Journal
    Journal --> Exit["Sign out and clear the page"]
```

The page also handles an expired session. It clears personal content, closes open dialogs and offers a sign-in link. It verifies the account again after a hidden tab returns or the browser restores a page from its history.

## 2. System architecture

```mermaid
flowchart TD
    Browser["Browser"] --> Before["Public Before You Buy"]
    Before --> Deals["CheapShark API"]
    Before --> Local["Browser saved games and budget"]
    Browser --> Journal["After You Buy journal"]
    Journal --> Auth["Auth0 hosted login"]
    Auth --> SDK["Express Auth0 SDK and cookie session"]
    Journal --> API["Express purchase API"]
    SDK --> API
    API --> Access["Check identity and record owner"]
    Access --> Store["Purchase store"]
    Store --> Mongo["MongoDB beyond_the_buy"]
    Store -. "Local development option" .-> File["Separate local JSON file"]
```

Auth0 handles the login transaction. The official SDK validates its result and reads the encrypted cookie session. Our server derives the owner ID from the trusted issuer and the verified subject. It does not use the email address as the database identity. [Auth0 SDK documentation.]

The browser sends ordinary same-origin requests. No password or access token is stored in browser localStorage by this project.

## 3. Data structure and ownership

```mermaid
erDiagram
    AUTH0_ACCOUNT ||--o{ PURCHASE : owns
    AUTH0_ACCOUNT {
        string issuer
        string subject
        string derived_owner_id
    }
    PURCHASE {
        ObjectId _id PK
        string ownerId FK
        string gameTitle
        integer amountMinor
        string currency
        string purchaseReason
        string expectation
        string playStatus
        integer ratingStars
        string worthIt
        string reflection
        boolean isRetrospective
        datetime createdAt
        datetime updatedAt
    }
```

`AUTH0_ACCOUNT` is a logical external identity, not a local MongoDB users collection. `ownerId` is a SHA-256 digest of the configured issuer, a separator and the verified subject. The database stores that value on each purchase. Hashing is only a stable identifier mapping. The access checks provide the authorization.

`amountMinor`, `currency`, `ratingStars` and `worthIt` can be absent or null where the form allows it. `ratingStars: null` means no rating. Scores are integers from 1 to 5. A recorded price requires a currency. There is no exchange rate conversion.

## Access rules

| Request | Server rule |
| --- | --- |
| `GET /api/me` | Return the verified account's display details |
| `GET /api/purchases` | Query only that account's latest 50 records |
| `GET /api/purchases/:id` | Match both record ID and owner ID |
| `POST /api/purchases` | Add the owner ID on the server |
| `PUT /api/purchases/:id` | Match both IDs and validate allowed changes |
| `DELETE /api/purchases/:id` | Match both IDs before deleting |

Missing login returns 401. An absent record or another user's record returns 404. Every purchase response carries `X-User-ID` so the page can discard a response for an old account. `X-Expected-User-ID` is an extra check against a stale tab. It never authenticates a request. A mismatch returns 409 before reading or writing records.

These checks follow OWASP's guidance to verify permissions on every request. Hiding an edit button alone does not prevent a direct HTTP request. [OWASP Authorization Cheat Sheet.]

## Storage decisions

The default MongoDB database is `beyond_the_buy`, separate from P2's `after_you_buy`. Old ownerless records remain separate. A new login is never allowed to claim them automatically.

The local development store also requires authenticated owners. It writes to a temporary file and renames it after a successful write. A failed write leaves the saved records unchanged and does not permanently break the write queue. It is designed for one local server process. Production requires MongoDB.

## Sources

- DESN31927, *Fall 2026 Project 3*, pp. 1–4, supplied by YiFan Chen.
- Course resource, *An Evolution of Use Cases*, p. 1, supplied by YiFan Chen.
- https://github.com/auth0/auth0-express/tree/main/packages/auth0-express
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html

This file describes the implementation and planned user experience. It is not a report of user research or a claim that real Auth0 and Atlas tests have already passed.
