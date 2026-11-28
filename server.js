const express = require("express");
const OpenAI = require("openai");
const app = express();

app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.send("Beltaji AI Server is running");
});

app.post("/api/chat", async (req, res) => {
  if (!process.env.APP_ACCESS_TOKEN ||
      req.headers.authorization !==
      `Bearer ${process.env.APP_ACCESS_TOKEN}`) {
    return res.status(401).json({
      error: "Unauthorized"
    });
  }

  try {
    const { message, context } = req.body;

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Message is required"
      });
    }

    const client = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY
    });

    const response = await client.responses.create({
      model: "gpt-5.4-mini",
      instructions: `أنت مساعد Beltaji AI
      متخصص في تحليل المبيعات ومتابعة المندوبين
      والزبائن والتقارير والمقارنات
      أجب باللغة العربية بشكل واضح ودقيق
      واعتمد على البيانات المرفقة
      ولا تخترع أرقاماً غير موجودة`,
      input: JSON.stringify({
        message,
        context: context || {}
      }),
      max_output_tokens: 2000,
      store: false
    });

    res.json({
      reply: response.output_text
    });

  } catch (error) {
    console.error(error.status || "API error");
    res.status(500).json({
      error: "Beltaji AI connection failed"
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("Beltaji AI Server started");
});
