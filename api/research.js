// /api/research — Vercel Serverless Function
// Anthropic'in API'si tarayıcıdan doğrudan çağrılamaz (CORS) ve API anahtarı
// istemciye asla konmamalı. Bu fonksiyon ikisini de çözer: anahtar yalnızca
// burada, sunucu tarafında (Vercel ortam değişkeni) yaşar; istemci sadece
// kendi /api/research uç noktamızı çağırır.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Sadece POST desteklenir." });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "ANTHROPIC_API_KEY ortam değişkeni ayarlanmamış. Vercel proje ayarlarından ekleyin.",
    });
  }

  const { system, user, search } = req.body || {};
  if (!system || !user) {
    return res.status(400).json({ error: "system ve user alanları zorunludur." });
  }

  const body = {
    model: "claude-sonnet-4-6",
    max_tokens: 1000,
    system,
    messages: [{ role: "user", content: user }],
  };
  if (search) body.tools = [{ type: "web_search_20250305", name: "web_search" }];

  try {
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data?.error?.message || "Anthropic API hatası." });
    }

    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    return res.status(200).json({ text });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Sunucu hatası." });
  }
}
