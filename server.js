const express = require("express");
const OpenAI = require("openai");

const app = express();

// Handle browser CORS preflight requests before the API routes.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: "10mb" }));

app.get("/", (req, res) => {
  res.status(200).send("Beltaji AI Server is running");
});

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true, service: "Beltaji AI Server" });
});

app.post("/api/chat", async (req, res) => {
  if (!process.env.APP_ACCESS_TOKEN) {
    console.error("Missing APP_ACCESS_TOKEN environment variable");
    return res.status(500).json({ error: "Server access token is not configured" });
  }

  if ((req.headers.authorization || "") !== `Bearer ${process.env.APP_ACCESS_TOKEN}`) {
    console.warn("Rejected /api/chat request: invalid access token");
    return res.status(401).json({ error: "Unauthorized: invalid access token" });
  }

  if (!process.env.OPENAI_API_KEY) {
    console.error("Missing OPENAI_API_KEY environment variable");
    return res.status(500).json({ error: "OpenAI API key is not configured on the server" });
  }

  const { message, context } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required" });
  }

  try {
    console.log("Received /api/chat request");

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: "gpt-5.4-mini",
      tools: [{
        type: "web_search",
        search_context_size: "medium",
        user_location: { type: "approximate", country: "PS", city: "Ramallah", region: "West Bank", timezone: "Asia/Hebron" }
      }],
      tool_choice: "auto",
      reasoning: { effort: "low" },
      instructions: `أنت BELTAJI GPT مساعد محادثة طبيعي لمشرف مبيعات.
أجب بالعربية الفلسطينية الواضحة وبأسلوب قريب من ChatGPT.
أنت تملك إمكانية البحث المباشر عبر الإنترنت بواسطة أداة web_search. استخدمها عندما يسأل المستخدم عن معلومات حديثة أو أخبار أو أسعار أو شركات أو منتجات أو أي معلومة تحتاج تحققاً من الإنترنت. لا تقل إنك لا تملك صلاحية التصفح.
إذا سأل المستخدم عن الوقت أو التاريخ الحالي فاستخدم الوقت المحلي المرفق في السياق ولا تبحث عنه في الإنترنت.
عند استخدام الإنترنت اذكر المصادر كرابط واضح قابل للنقر ولا تخترع مصادر.
في أسئلة المبيعات اعتمد على بيانات dataset المرفقة فقط ولا تخلط نتائج الإنترنت ببيانات الشركة.
لا تخترع أرقاماً أو نتائج غير موجودة. إذا لم تكفِ البيانات فاذكر ذلك بوضوح ولا تفترض القيم الناقصة صفراً.
احتفظ بسياق المحادثة الحالية فقط وأجب بشكل طبيعي وتفاعلي.`,
      input: JSON.stringify({
        message: message.trim(),
        context: context || {},
        currentLocalTime: new Intl.DateTimeFormat("ar-PS", { timeZone: "Asia/Hebron", dateStyle: "full", timeStyle: "long" }).format(new Date())
      }),
      max_output_tokens: 2000,
      store: false
    });

    let reply = response.output_text || "";
    const citations = (response.output || [])
      .flatMap(item => Array.isArray(item.content) ? item.content : [])
      .flatMap(part => Array.isArray(part.annotations) ? part.annotations : [])
      .filter(item => item.type === "url_citation" && item.url)
      .map(item => ({ title: item.title || item.url, url: item.url }));
    const uniqueCitations = [...new Map(citations.map(item => [item.url, item])).values()];
    if (uniqueCitations.length) {
      reply += "\n\nالمصادر:\n" + uniqueCitations.map(item => `[${item.title}](${item.url})`).join("\n");
    }
    if (typeof reply !== "string" || !reply.trim()) {
      console.error("OpenAI returned an empty response");
      return res.status(502).json({ error: "The AI returned an empty response" });
    }

    console.log("OpenAI response completed successfully");
    return res.status(200).json({ reply });
  } catch (error) {
    console.error("OpenAI request failed:", {
      status: error.status || null,
      code: error.code || null,
      type: error.type || null,
      message: error.message || "Unknown error"
    });

    return res.status(502).json({
      error: "OpenAI request failed",
      details: error.message || "Unknown error"
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Beltaji AI Server started on port ${PORT}`);
});
