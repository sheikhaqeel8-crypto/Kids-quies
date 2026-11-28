// Turns a photo of a book page into a children's quiz using the Claude API.
// The API key lives only here, as the ANTHROPIC_API_KEY secret. It never ships inside the app.
const MODEL = Deno.env.get("QUIZ_MODEL") ?? "claude-sonnet-5-5";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const LANGS: Record<string, string> = { en: "English", ur: "Urdu (اردو, written in Urdu script)" };
const DIFFS: Record<string, string> = { easy: "easy", medium: "medium", hard: "hard" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "server_not_configured" }, 500);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const image = typeof b.image === "string" ? b.image : "";
  if (!image || image.length > 6_000_000) return json({ error: "bad_image" }, 413);
  const lang = LANGS[String(b.language)] ? String(b.language) : "en";
  const diff = DIFFS[String(b.difficulty)] ?? "medium";
  const count = [5, 10, 15].includes(Number(b.count)) ? Number(b.count) : 5;
  const level = ["1-3", "4-5", "6-8"].includes(String(b.level)) ? String(b.level) : "4-5";

  const prompt =
    "You are a friendly teacher who writes quizzes for children. The attached image is a photo of a book page. " +
    `Write ${count} multiple-choice questions using ONLY the information on that page. ` +
    `Write the questions, options and explanations in ${LANGS[lang]}, translating from the page if the page is in another language. ` +
    `Target children in class ${level}, difficulty: ${diff}. ` +
    "Each question has exactly 4 options and exactly one correct one. Keep questions short and clear. " +
    "In 'why' give one simple sentence explaining why the answer is correct. " +
    "If the photo has no readable text, return an empty questions list. " +
    'Reply with only JSON: {"title":"topic of the page","questions":[{"q":"...","options":["..","..","..",".."],"answer":0,"why":"..."}]} where answer is the 0-based index of the correct option.';

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: prompt },
        ],
      }],
    }),
  });
  if (r.status === 429) return json({ error: "rate_limited" }, 429);
  if (!r.ok) return json({ error: "upstream_error" }, 502);

  const data = await r.json();
  const text: string = (data.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
  const m = text.match(/\{[\s\S]*\}/);
  try { return json(JSON.parse(m ? m[0] : text)); } catch { return json({ error: "bad_model_output" }, 502); }
});
