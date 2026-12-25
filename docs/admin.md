# Portfolio studio

## Activate on Vercel

1. In your existing Vercel project, connect the GitHub repository and deploy main. Use the Other preset, repository root, no build command. The dashboard needs the Node function in api/studio.js.
2. Under Storage or Marketplace, create a dedicated Upstash Redis database. Connect it to this project for Production. Choose a region near the function. Leave automatic key eviction off. Keep previews separate.
3. Under Settings → Environment Variables confirm either KV_REST_API_URL and KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set. Use the read/write REST token. Add PORTFOLIO_ADMIN_PASSWORD as a sensitive Production variable. Generate a unique random password of at least 20 characters in a password manager. Never commit credentials.
4. Redeploy after adding variables. Visit /admin and sign in. With no variables the original portfolio remains available and the API returns 503. To revoke sessions, change the password and redeploy. Protect old deployments or remove them when rotating credentials.

## World map

Open /admin and choose World map in the menu. Pick a thing, tap the map to place it, drag its pin to move it. Tap a pin to set its type, title, details, link, image, turn and size, or to duplicate or delete it. A thing with a title and details, a link or an image gets a marker that riders can open. Titles show on signs, images on picture boards. The map holds 200 things. Press Publish, then reload the portfolio. No deployment is needed.

## Visitor Wall

Visitors leave a signature, a sticker or a small flag at the wall between home and the lighthouse. The visitor sees it at once, nobody else does until you press Approve under Visitor Wall in /admin. Refuse deletes it for good, and so does Delete for one already approved. Changes need no publishing and reach visitors within a minute or two. The world shows the newest 32 signatures and stickers and the newest 16 flags. The last 200 approved ones are kept. At most 150 can wait: after that new ones are turned away until you decide on some. Names are limited to 14 characters, with links and common offensive words refused, and each connection can leave four in ten minutes. Drawings are not checked by a program, so look at each one.

## Whispers and lap times

Visitors share the latest 30 whispers and the best lap times (the top ten show in the game, 100 are kept). Whispers are limited to 30 characters, with links and common offensive words refused, and each connection is rate limited. Lap times come from the visitor's browser, so a determined visitor can send a false one. Delete either under Riders.

## Endless Canyon and speed check

The canyon list keeps the best run of each rider (1,000 at most). Scores come from the visitor's browser and are only checked for what is possible, so a determined visitor can send a false one.

Open the site with #check at the end of the address to measure the speed of a device at eleven places. The result is saved under a five-letter code for 30 days, without a name or an address: /api/speed?code=ABCDE shows it again.

## Editing

Content starts from admin/defaults.json. Add up to ten projects, and use Move up and Move down to order them. Use short titles, concise summaries and landscape images. Original projects retain their custom walkthrough unless detached. Media accepts JPEG, PNG or WebP. Résumé accepts PDF. Each upload is limited to 3 MB and is stored immediately under a public random URL. Avoid sensitive uploads. Replacement and deletion remove references on publish. Previous files stay in Redis and original assets remain in Git. Back up Redis before removing any unreferenced files.

Publish updates both views on the next load without a deployment. Drafts are in memory only. Sessions last one hour. If sign-in expires, sign back in on the same tab. Stale edits are rejected. Reload to get the current version. The bundled site acts as a fallback when storage is unavailable. Static fallback content can differ from published data.

Overview counts page loads in UTC over 30 days, including repeats. It does not identify unique visitors or filter bots. Public counters can be inflated. Check storage usage as media accumulates. Configure Vercel firewall rate limits for /api/studio if needed.
