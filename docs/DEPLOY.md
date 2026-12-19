# Deploying ReceiptVault

Vercel serves the pages and forwards `/api` to Render, which runs the server. Neon holds the data and Cloudinary the receipt files. Never commit or paste a secret into a file.

## 1. Before you start
- Neon: make a new, empty database or branch for production, so there is nothing to clean. Pick Singapore, near the server in `render.yaml`.
- Cloudinary: run `npm run check:storage`. Both files must say `ok`.
- Push the `main` branch to GitHub.

## 2. Render (the server)
1. New > Blueprint > choose this repository. Render reads `render.yaml`.
2. Fill in: `DATABASE_URL` (production), `GEMINI_API_KEY`, `GROQ_API_KEY`, `GROQ_MODEL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. For `CLIENT_ORIGIN`, enter `https://receiptvault.vercel.app` for now. `JWT_SECRET` is made by Render.
3. Apply. The database is set up on every start.
4. Open `https://<your-service>.onrender.com/api/health`. It must show `"ok":true,"db":true`.
5. If the address is not `receiptvault-api.onrender.com`, change it in `vercel.json`, commit and push.

## 3. Vercel (the pages)
1. Add New > Project > import the repository. Keep the root directory as it is: `vercel.json` sets the rest. No environment variables are needed.
2. Deploy, then copy the site address.
3. In Render, set `CLIENT_ORIGIN` to that exact address, without a final slash.

## 4. Live check
- [ ] Sign up, reload, and stay signed in
- [ ] Type an expense, and say one
- [ ] Upload a photo and a PDF, then open both from All expenses
- [ ] Repeat the sign-in and a photo on a phone
- [ ] Wait 20 minutes, reload: the waiting screen shows, then the app opens
- [ ] The browser console shows no Content-Security-Policy errors
- [ ] The rate limit counts each visitor separately (`TRUST_PROXY_HOPS`)

## 5. Sample account
From your computer, with the production database address in this one terminal only (PowerShell):
```powershell
$env:DATABASE_URL = "<production address>"; npm run sample; Remove-Item Env:DATABASE_URL
```
It makes `sample@example.com` with four months of made-up entries ending yesterday, and prints the sign-in. Run it again to undo what visitors changed and to bring the dates up to date. Then add the site address and this sign-in to README.md and your portfolio, with a note to use made-up data only and that the first load can be slow.

Share the address with recruiters only until LAUNCH.md is complete.

## If something fails
| What you see | Look at |
|---|---|
| "Waking up the server" for over two minutes | Render logs; the address in `vercel.json` |
| Health shows `"db":false` | `DATABASE_URL` in Render |
| "The receipt file itself could not be saved" | The three Cloudinary values |
| Entries always need review | `GEMINI_API_KEY`, then `GROQ_API_KEY` |
