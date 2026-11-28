# Quiz Camera (Android)

The Quiz Camera web app wrapped as an Android app with Capacitor. Photograph a book page, get a quiz in English or Urdu.

- `www/` is the app (HTML, JS, CSS, sounds are all synthesized in code).
- `android/` is the Android Studio project.
- `../supabase/functions/generate-quiz/` is the backend that asks Claude to write the questions. The Claude API key stays there, never in the app.

## Get an APK
Push to a `claude/**` branch or run **Actions → Build Quiz Camera APK → Run workflow**, then download the `Quiz-Camera-APK` artifact.
Locally: `npm install && npx cap sync android && cd android && ./gradlew assembleDebug`.

## Turn on question generation
Until this is done the app still opens and plays the built-in demo quiz.
1. Create a Claude API key at https://console.anthropic.com (API billing is separate from a claude.ai subscription).
2. Deploy `generate-quiz` to a Supabase project and set the secret `ANTHROPIC_API_KEY`.
3. Put the function URL and the project's public (anon) key into `www/config.js`, then rebuild the APK.
