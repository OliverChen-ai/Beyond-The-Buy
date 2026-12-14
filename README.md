<img src="public/assets/beyond.png" align="right" width="80" alt="Beyond the Buy pixel cat logo">

# Beyond the Buy

**YiFan Chen** · DESN31927 System Design · Project 3 · Sheridan College · Fall 2026

[Open Beyond the Buy](https://beyond-the-buy.onrender.com/) · [Browse game deals](https://beyond-the-buy.onrender.com/before.html) · [Open the journal](https://beyond-the-buy.onrender.com/after-you-buy/)

A game can be 80% off and still sit in my backlog for a year. I wanted to know which games I actually played and which ones I felt were worth buying.

I built **Before You Buy** to compare PC game prices and **After You Buy** to record what happened after a purchase. **Beyond the Buy** connects both projects through a personal account. I can follow a game from my wishlist to my journal and look back at it in my year in games.

<p align="center">
  <img src="public/assets/beyondthebuyhero.png" width="480" alt="A sleeping cat beside a game console, an open journal and a controller at sunset">
</p>

## Try it with one game

You can browse deals without signing in. Sign in with your own account to save a wishlist, keep a journal and see your yearly recap.

1. Find a game in **Before You Buy** and select **+ Wishlist**. You can also enter a title directly in **Wishlist**.
2. Open **Wishlist** and choose **I bought it**. Enter the price you paid and the purchase date. This records a purchase without charging you.
3. In **After You Buy**, choose **Edit & reflect**. Update your play status, add hours and write down whether the game met your expectations.
4. Go back to **Beyond the Buy** and select the purchase year and currency. Check your **Backlog** or open **Year in games** to print your recap or save it as a PDF.

For example, I logged *Terraria* at CAD 4.99 and recorded three hours of play. That comes to CAD 1.66 per hour. My rating and notes tell me how much I enjoyed those hours.

## How the system works

The interface uses HTML, CSS and JavaScript. A Node.js server runs Express on Render. CheapShark supplies game deals, Auth0 handles sign-in and Mongoose connects the server to MongoDB Atlas.

| Design choice | What happens in the app |
| --- | --- |
| Local plan and personal wishlist | **Save game** keeps a comparison on the current browser. **+ Wishlist** saves a title to the signed-in account across devices. |
| One record per wishlist conversion | **I bought it** updates the existing wishlist entry. A wish only counts toward spending once it becomes a purchase. |
| Separate journals | The server derives an owner ID from the verified Auth0 session. It checks ownership when reading or changing personal records. |
| Spending and play time | The monthly budget uses the preferred currency. Annual spending keeps currencies separate. Yearly reports group games by purchase year and use the latest recorded hours. |
| Missing information | A free game counts as zero. An unknown price stays blank. A game needs a price and positive play time before the app can calculate cost per hour. |

The [reporting code](public/stats.mjs) uses simple rules to suggest a play style after three purchases. The app calculates this in the browser.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run setup
```

The setup script creates a private `.env` file with a random session secret. It leaves an existing file unchanged. Use [the environment template](.env.example) to check the field names.

Create an Auth0 **Regular Web Application** and copy its domain, client ID and client secret into `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET` in your local `.env`.

| Setting | Local value |
| --- | --- |
| Client authentication method | Client Secret (Post) |
| `APP_BASE_URL` | `http://localhost:3000` |
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |
| `MONGODB_DB` | `beyond_the_buy` |

For local development, leave `MONGODB_URI` empty to use file storage with a single Node process. Auth0 is still required for sign-in. To use MongoDB, supply your own connection string.

```sh
npm run check
npm test
npm start
```

Open [localhost:3000](http://localhost:3000/). The syntax checks and automated tests can run without live credentials.

<details>
<summary>Routes and data storage</summary>

| Route | Purpose |
| --- | --- |
| `/` | Public welcome page or personal overview |
| `/before.html` | Game search and local price planner |
| `/after-you-buy/` | Personal journal and purchase editor |
| `/#wishlist`, `/#backlog`, `/#profile`, `/#wrapped` | Personal views |
| `GET /api/health` | Service health |
| `GET /api/me` | Verified account identity |
| `GET /api/library` | Full account collection and preferences |
| `GET`, `PUT /api/profile` | Profile and monthly budget in minor currency units |
| `POST /api/wishes` | Add a title or return an existing wish |
| `POST`, `DELETE /api/wishes/:id` | Convert or remove a wish |
| `GET`, `POST /api/purchases` | List the latest 50 purchases or create one |
| `GET`, `PUT`, `DELETE /api/purchases/:id` | Read, update or delete a purchase belonging to the current account |

The server hashes the Auth0 issuer and subject to create the owner ID. Profiles use this ID as their document key. Changing the issuer or user identity changes which records the account can access.

The purchases collection accepts older records without a `wished` flag. New wishes use `wished=true` and a unique partial index on `ownerId` and `wishKey`. A single MongoDB update checks ownership and wish status before conversion.

Reports currently load the full account library. Larger collections would benefit from pagination and server-side aggregation.

</details>

<details>
<summary>Deploy on Render and verify the app</summary>

Create a Node web service with Node.js 24. Use `npm ci` as the build command and `APP_BASE_URL="$RENDER_EXTERNAL_URL" npm start` as the start command for the default Render URL.

Set `NODE_ENV=production` and `MONGODB_DB=beyond_the_buy`. Add the three Auth0 application values, a fresh `AUTH0_SESSION_SECRET` and the production `MONGODB_URI` in the service environment. Keep credentials and local data out of Git.

Add the service's HTTPS origin followed by `/auth/callback` to Auth0's allowed callback URLs. Add the HTTPS origin to its allowed logout URLs. Allow the service's outbound addresses in Atlas.

Check `/api/health` and sign in with two test accounts. Save a purchase in one account, sign out and confirm the second account has a separate journal. Sign back into the first account and check the record on another device.

</details>

## Credits

I built this project on my earlier work in Before You Buy and After You Buy. I used ChatGPT to help with the interface, implementation, debugging, tests and documentation. The [starter notes](docs/starter/) describe the earlier prototype.

- [CheapShark API](https://apidocs.cheapshark.com/) for game prices and store offers
- [Auth0 Express SDK](https://github.com/auth0/auth0-express) for sign-in and sessions
- [Mongoose](https://mongoosejs.com/) for MongoDB models and validation
