const express = require("express");
const OpenAI = require("openai");

const app = express();

// CORS settings
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "10mb" }));

app.get("/", (req, res) => {
  res.status(200).send("Beltaji AI Server is running");
});

app.get("/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "Beltaji AI Server"
  });
});

app.post("/api/chat", async (req, res) => {
  if (!process.env.APP_ACCESS_TOKEN) {
    return res.status(500).json({
      error: "Server access token is not configured"
    });
  }

  if (
    req.headers.authorization !==
    `Bearer ${process.env.APP_ACCESS_TOKEN}`
  ) {
    return res.status(401).json({
      error: "Unauthorized"
    });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({
      error: "OpenAI API key is not configured"
    });
  }

  const { message, context } = req.body || {};

  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({
      error: "Message is required"
    });
  }

  try {
    console.log("Received chat request");

    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });

    const response = await client.responses.create({
      model: "gpt-5.4-mini",

      instructions: `أنت مساعد Beltaji AI متخصص في تحليل المبيعات ومتابعة المندوبين والزبائن والتقارير والمقارنات.
أجب باللغة العربية بشكل واضح ودقيق وبأسلوب محادثة طبيعي.
اعتمد على البيانات المرفقة ولا تخترع أرقاماً أو نتائج غير موجودة.
إذا لم تكف البيانات للإجابة فاذكر ذلك بوضوح.`,

      input: JSON.stringify({
        message: message.trim(),
        context: context || {}
      }),

      max_output_tokens: 2000,
      store: false
    });

    const reply = response.output_text;

    if (!reply || !reply.trim()) {
      return res.status(502).json({
        error: "The AI returned an empty response"
      });
    }

    console.log("Chat completed successfully");

    return res.json({ reply });

  } catch (error) {
    console.error("OpenAI error:", {
      status: error.status,
      code: error.code,
      message: error.message
    });

    return res.status(502).json({
      error: "OpenAI request failed",
      details: error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Beltaji AI Server started on port ${PORT}`);
});
