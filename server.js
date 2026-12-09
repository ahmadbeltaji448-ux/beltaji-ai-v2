const express = require("express");
const OpenAI = require("openai");

const app = express();
const crypto = require("crypto");
let client;
const failed = new Map();
function tokenMatches(a,b){const hash=x=>crypto.createHash("sha256").update(x).digest();return crypto.timingSafeEqual(hash(a),hash(b));}
function accessAllowed(req,res){
 const token=process.env.APP_ACCESS_TOKEN;
 if(!token){res.status(500).json({error:"Server access token is not configured"});return false;}
 const now=Date.now(), ip=req.ip;for(const [k,v] of failed)if(v.until<=now)failed.delete(k);
 const rec=failed.get(ip);if(rec&&rec.count>=8){res.status(429).json({error:"Too many attempts; retry in 10 minutes"});return false;}
 if(!tokenMatches(req.headers.authorization||"",`Bearer ${token}`)){failed.set(ip,{count:(rec?.count||0)+1,until:rec?.until||now+600000});res.status(401).json({error:"Unauthorized: invalid access token"});return false;}
 failed.delete(ip);return true;
}
// Render sits behind a reverse proxy. Trust only the nearest proxy hop.
app.set("trust proxy",1);

// Handle browser CORS preflight requests before the API routes.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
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

app.get("/api/auth",(req,res)=>{if(accessAllowed(req,res))res.json({ok:true});});

app.post("/api/chat", async (req, res) => {
  if (!accessAllowed(req,res)) return;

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

    client ||= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    let parsed={};try{parsed=typeof context==='string'?JSON.parse(context):context||{};}catch(e){}
    const sales=parsed.requestType==='sales';
    const useWeb=!sales;
    const options={
      model: "gpt-5.4-mini",
      ...(useWeb?{tools: [{
        type: "web_search",
        search_context_size: "medium",
        user_location: { type: "approximate", country: "PS", city: "Ramallah", region: "West Bank", timezone: "Asia/Hebron" }
      }],
      tool_choice: "auto"}:{}),
      reasoning: { effort: "low" },
      instructions: `أنت BELTAJI GPT مساعد محادثة طبيعي لمشرف مبيعات.
أجب بالعربية الفلسطينية الواضحة وبأسلوب قريب من ChatGPT.
أنت تملك إمكانية البحث المباشر عبر الإنترنت بواسطة أداة web_search. استخدمها عندما يسأل المستخدم عن معلومات حديثة أو أخبار أو أسعار أو شركات أو منتجات أو أي معلومة تحتاج تحققاً من الإنترنت. لا تقل إنك لا تملك صلاحية التصفح.
إذا سأل المستخدم عن الوقت أو التاريخ الحالي فاستخدم الوقت المحلي المرفق في السياق ولا تبحث عنه في الإنترنت.
عند استخدام الإنترنت اذكر المصادر كرابط واضح قابل للنقر ولا تخترع مصادر.
في أسئلة المبيعات اعتمد على بيانات dataset المرفقة فقط ولا تخلط نتائج الإنترنت ببيانات الشركة.
لا تخترع أرقاماً أو نتائج غير موجودة. إذا لم تكفِ البيانات فاذكر ذلك بوضوح ولا تفترض القيم الناقصة صفراً.
احتفظ بسياق المحادثة الحالية فقط وأجب بشكل طبيعي وتفاعلي. في التحليلات أضف خلاصة تنفيذية عملية قصيرة ووضح الافتراضات ونقص البيانات. لا تخمن المقارنة إذا كانت الفترات مختلفة. إذا كان السؤال عن هدف النمو استخدم مبيعات 2025 كخط أساس فقط إذا كان المقصود النمو السنوي.`,
      input: JSON.stringify({
        message: message.trim(),
        context: context || {},
        currentLocalTime: new Intl.DateTimeFormat("ar-PS", { timeZone: "Asia/Hebron", dateStyle: "full", timeStyle: "long" }).format(new Date())
      }),
      max_output_tokens: 2000,
      store: false
    };
    const streaming=(req.headers.accept||'').includes('application/x-ndjson');
    let response;
    if(streaming){
      res.status(200).set({'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();
      const abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort();});
      const stream=await client.responses.create({...options,stream:true},{signal:abort.signal});
      for await(const event of stream){if(abort.signal.aborted)return;if(event.type==='response.output_text.delta')res.write(JSON.stringify({delta:event.delta})+'\n');else if(event.type==='response.completed')response=event.response;else if(event.type==='response.failed'||event.type==='response.incomplete')throw new Error('تعذر إكمال الإجابة');}
      if(!response)throw new Error('لم تكتمل الإجابة');
    }else response=await client.responses.create(options);
    let reply = response.output_text || (response.output||[]).flatMap(i=>i.content||[]).filter(i=>i.type==='output_text').map(i=>i.text).join('') || "";
    const citations = (response.output || [])
      .flatMap(item => Array.isArray(item.content) ? item.content : [])
      .flatMap(part => Array.isArray(part.annotations) ? part.annotations : [])
      .filter(item => item.type === "url_citation" && item.url)
      .map(item => ({ title: item.title || item.url, url: item.url }));
    const uniqueCitations = [...new Map(citations.map(item => [item.url, item])).values()];
    if (uniqueCitations.length) {
      const sources="\n\nالمصادر:\n"+uniqueCitations.map(item=>`[${item.title}](${item.url})`).join("\n");reply+=sources;if(streaming)res.write(JSON.stringify({delta:sources})+'\n');
    }
    if (typeof reply !== "string" || !reply.trim()) {
      console.error("OpenAI returned an empty response");
      if(streaming){res.end(JSON.stringify({error:"رد فارغ"})+"\n");return;}return res.status(502).json({ error: "The AI returned an empty response" });
    }

    console.log("OpenAI response completed successfully");
    if(streaming){res.end(JSON.stringify({done:true})+"\n");return;}return res.status(200).json({ reply });
  } catch (error) {
    console.error("OpenAI request failed:", {
      status: error.status || null,
      code: error.code || null,
      type: error.type || null,
      message: error.message || "Unknown error"
    });

    if(res.headersSent){if(!res.writableEnded)res.end(JSON.stringify({error:"تعذر إكمال الإجابة من السيرفر"})+"\n");return;}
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
