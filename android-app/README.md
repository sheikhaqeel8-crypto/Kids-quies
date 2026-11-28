# Quiz Camera (Android)

The Quiz Camera web app wrapped as an Android app with Capacitor. Photograph a book page, get a quiz in English or Urdu.

- `www/` is the app (sounds are synthesized in code, no audio files).
- `android/` is the Android Studio project.
- `../worker/` is a tiny free backend (Cloudflare Workers) that asks Google Gemini to write the questions. The API key stays there, never in the app.

Everything used here has a free plan: GitHub Actions (APK build), Cloudflare Workers (100,000 requests a day) and the Gemini API free tier (needs no card; limits are set by Google).

## Get an APK
Push to a `claude/**` branch, or run **Actions → Build Quiz Camera APK → Run workflow**, then download the `Quiz-Camera-APK` artifact.
Locally: `npm install && npx cap sync android && cd android && ./gradlew assembleDebug`.

## Turn on question generation
Until this is done the app still opens and plays the built-in demo quiz.
1. Get a free key at https://aistudio.google.com/apikey.
2. Create a free Cloudflare account, then deploy `worker/` (dashboard: Workers & Pages → Create → paste `worker.js`; or `cd worker && npx wrangler deploy`).
3. In the worker's Settings add the secret `GEMINI_API_KEY`, and optionally a secret `APP_KEY` (any long random string).
4. Put the worker address (and the same `APP_KEY`) into `www/config.js`, then rebuild the APK.
