// Worker version 9: reports which model answered and how long it took.
// Quiz Camera backend: a free Cloudflare Worker that asks Google Gemini (free tier) to write the quiz.
// Secrets (set in the Cloudflare dashboard, never in the app):
//   GEMINI_API_KEY  required, a free key from https://aistudio.google.com/apikey
//   APP_KEY         optional, a random string; if set, the app must send it as x-app-key
// Variable (optional): GEMINI_MODEL, defaults to gemini-2.5-flash
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-app-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const LANGS = { en: "English", ur: "Urdu (اردو, written in Urdu script)" };

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    if (env.APP_KEY && req.headers.get("x-app-key") !== env.APP_KEY) return reply({ error: "forbidden" }, 403);
    // Find the Gemini key. Normal case: a secret named GEMINI_API_KEY. Also tolerated: a differently named
    // secret containing "gemini" or "google", and (temporary safety net) a key pasted into the NAME field by mistake.
    const names = Object.keys(env);
    const keyName = ["GEMINI_API_KEY", ...names].find((k) => /gemini|google/i.test(k) && typeof env[k] === "string" && env[k].trim());
    const mistaken = names.find((k) => /^(AIza[\w-]{30,}|AQ\.[\w-]{30,})$/.test(k));
    const apiKey = keyName ? env[keyName].trim() : mistaken || "";
    if (!apiKey) {
      const seen = names.map((n) => `${n.length > 30 ? `<${n.length}-char name>` : n}(${typeof env[n] === "string" ? env[n].length + " chars" : typeof env[n]})`).join(", ");
      return reply({ error: "server_not_configured", detail: "worker sees: " + (seen || "nothing") }, 500);
    }

    let b;
    try { b = await req.json(); } catch { return reply({ error: "bad_json" }, 400); }
    const image = typeof b.image === "string" ? b.image : "";
    if (!image || image.length > 4_000_000) return reply({ error: "bad_image" }, 413);
    const lang = LANGS[b.language] ? b.language : "en";
    const diff = ["easy", "medium", "hard"].includes(b.difficulty) ? b.difficulty : "medium";
    const count = [5, 10, 15].includes(Number(b.count)) ? Number(b.count) : 5;
    const level = ["1-3", "4-5", "6-8"].includes(b.level) ? b.level : "4-5";

    const prompt =
      "You are a friendly teacher who writes quizzes for children. The attached image is a photo of a book page. " +
      `Write ${count} multiple-choice questions using ONLY the information on that page. ` +
      `Write the questions, options and explanations in ${LANGS[lang]}, translating from the page if the page is in another language. ` +
      `Target children in class ${level}, difficulty: ${diff}. ` +
      "Each question has exactly 4 options and exactly one correct one. Keep questions short and clear. " +
      "In 'why' give one simple sentence explaining why the answer is correct. " +
      "If the photo has no readable text, return an empty questions list. " +
      'Reply with only JSON: {"title":"topic of the page","questions":[{"q":"...","options":["..","..","..",".."],"answer":0,"why":"..."}]} where answer is the 0-based index of the correct option.';

    // Models are retired, slow or overloaded from time to time, so try several in turn.
    // Thinking is kept minimal so a book page answers in seconds. Each attempt has a time limit and
    // the whole request stays within about 60 seconds. `trail` records what happened, for error messages.
    const models = [env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-flash-lite-latest", "gemini-flash-latest"].filter(Boolean);
    const parts = [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: image } }];
    const mkBody = (fast) => JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.7, ...(fast ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
    });
    const t0 = Date.now();
    const trail = [];
    let r = null;
    let usedModel = "";
    attempts: for (const model of models) {
      for (const fast of [true, false]) {
        const left = 60000 - (Date.now() - t0);
        if (left < 5000) break attempts;
        let res;
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: "POST",
            headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
            body: mkBody(fast),
            signal: AbortSignal.timeout(Math.min(model === models[0] || model === "gemini-3.8-flash" ? 20000 : 25000, left)),
          });
        } catch {
          trail.push(`${model}: timeout`);
          continue attempts; // too slow: next model
        }
        if (res.status === 404 || res.status >= 500) { trail.push(`${model}: ${res.status}`); r = res; continue attempts; }
        r = res;
        if (res.status !== 400) { usedModel = model; break attempts; } // success or a real error
        trail.push(`${model}${fast ? " (fast)" : ""}: 400`); // maybe the thinking setting is not accepted: retry without it
      }
    }
    if (!r || !r.ok) {
      if (r && r.status === 429) return reply({ error: "rate_limited" }, 429);
      let msg = "";
      try { msg = r ? ((await r.json()).error || {}).message || "" : ""; } catch { /* ignore */ }
      const timedOut = !r || trail.every((t) => t.endsWith("timeout"));
      return reply({ error: timedOut ? "upstream_timeout" : "upstream_error", detail: `${trail.join("; ")} ${msg}`.trim().slice(0, 240) }, timedOut ? 504 : 502);
    }

    const data = await r.json();
    const text = ((data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || "").join("");
    const m = text.match(/\{[\s\S]*\}/);
    try { return reply({ ...JSON.parse(m ? m[0] : text), meta: { model: usedModel, seconds: Math.round((Date.now() - t0) / 100) / 10, tried: trail.length } }); } catch { return reply({ error: "bad_model_output" }, 502); }
  },
};
