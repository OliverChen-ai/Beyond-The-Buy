# Testing the first milestone

## What is tested automatically

Run `npm test` from the project root. These tests use real HTTP requests to a local Express app and real temporary JSON files. Test identities are injected by test code. The normal server does not provide an impersonation route or trust identity headers.

The suite covers:

- Signed-out requests return 401.
- A can create, read, update and delete A's records.
- B cannot list, read, edit or delete A's records.
- Sending an `ownerId` cannot change ownership.
- A stale expected-account header cannot save a record into a changed session.
- Saved records survive closing and reopening the local store.
- Parallel writes are serialized and a failed disk write does not corrupt memory or permanently block later writes.
- Invalid bodies, ratings and IDs produce client errors.
- Missing Auth0 settings stop startup. Production requires HTTPS and MongoDB.
- The actual Auth0 adapter refuses spoofed headers and the old P2 demo cookie without contacting an identity provider.

These tests establish local behavior. They do not prove that the owner's Auth0 tenant, live MongoDB database, proxy settings or deployed website work.

## Real account test to perform next

Use two different Auth0 accounts in separate browser profiles. Use fictional purchases. Record the observed result rather than copying the expected column as though it already happened.

| Step | Expected result | Observed evidence |
| --- | --- | --- |
| A signs in and creates `P3 - Account A Test` | A's list contains the new record | Not yet collected |
| B signs in | B's list does not contain A's record | Not yet collected |
| B requests A's ID directly | GET returns 404 | Not yet collected |
| B updates A's ID directly | PUT returns 404 and A's record is unchanged | Not yet collected |
| B deletes A's ID directly | DELETE returns 404 and A's record remains | Not yet collected |
| A signs out | Private API returns 401 and the page clears | Not yet collected |
| A signs back in | A's own records return | Not yet collected |
| Server restarts in Atlas mode | A's records still exist | Not yet collected |
| Compass opens `beyond_the_buy.purchases` | Owner and content match the saved record | Not yet collected |

## Direct requests from the browser

Use the Console tab in browser developer tools on the local journal page. Keep the request in the signed-in browser. Do not copy session cookies into chat or a shared document.

With A signed in, run:

```javascript
const aRecords = await fetch('/api/purchases').then(r => r.json());
console.table(aRecords.map(p => ({ id: p._id, title: p.gameTitle })));
```

Copy only the ID of A's fictional test record. In B's browser, replace the placeholder below with that ID:

```javascript
const aRecordId = 'PASTE_A_TEST_RECORD_ID';
const read = await fetch(`/api/purchases/${aRecordId}`);
console.log(read.status, await read.json());

const edit = await fetch(`/api/purchases/${aRecordId}`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ reflection: 'B should not be able to save this.' })
});
console.log(edit.status, await edit.json());

const remove = await fetch(`/api/purchases/${aRecordId}`, { method: 'DELETE' });
console.log(remove.status, await remove.json());
```

Each response should be 404. Return to A and confirm the record is unchanged. Testing only whether B's page hides the record is insufficient.

After signing out, open the public Before You Buy page on the same origin and run:

```javascript
const signedOut = await fetch('/api/purchases');
console.log(signedOut.status, await signedOut.json());
```

It should return 401. To test persistence, stop and restart the server, then sign in again and inspect both the journal and MongoDB Compass.

## Interface checks

Check a narrow phone layout and a desktop layout. Test keyboard access to the account link, purchase form, custom selects and edit/delete dialogs. Revisit an old tab after changing accounts in another tab. Expired or changed identity should clear personal data and ask the user to sign in again.

The original image assets and major layout are preserved. Any screenshots made with simulated sessions are interface checks only. They are not evidence of a successful real Auth0 login.

## Remaining scope

The current list contains the latest 50 records. Full pagination, a public multiuser load test and a broader accessibility audit remain future work. No live Auth0 login or Atlas connection was made while preparing this development package.
