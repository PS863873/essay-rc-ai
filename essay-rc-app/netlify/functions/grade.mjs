// netlify/functions/grade.mjs
import OpenAI from "openai";

export const config = { path: "/.netlify/functions/grade" };

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const { topic, essay, answers, timerSecondsLeft } = JSON.parse(event.body || "{}");

    // Basic input guards
    if (!essay || !Array.isArray(answers) || answers.length !== 5) {
      return { statusCode: 400, body: JSON.stringify({ error: "Invalid payload" }) };
    }

    // Prompt: ask the model to return STRICT JSON (no prose)
    const system = `
You are an exam evaluator for banking exams. 
Return ONLY valid JSON with this schema:
{
  "essay": { "score": number, "rubric": string },
  "rc": { "score": number, "perQuestion": [0|1|2,0|1|2,0|1|2,0|1|2,0|1|2] },
  "feedback": string
}
Rules:
- Essay score max 15. Consider: relevance to topic, clarity, coherence, organization (intro/body/conclusion), grammar/spelling, vocabulary range, and word band (200–250).
- If word count is <170 or >320, deduct.
- RC: 5 questions, each 0/1/2. Total RC max 10.
- Be concise in rubric/feedback, 3–5 bullet lines max, no markdown.
`;

    const user = `
TOPIC: ${topic || "(not provided)"}

ESSAY (student):
${essay}

RC ANSWERS (Q1..Q5):
${answers.map((a,i)=>`Q${i+1}: ${a || ""}`).join("\n")}
`;

    // Use a small reasoning model for cost/speed; you can change the model name if needed
    const resp = await client.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    });

    const json = JSON.parse(resp.choices[0].message.content || "{}");

    // Clamp scores safely
    const essayScore = Math.max(0, Math.min(15, Number(json?.essay?.score ?? 0)));
    const rcScore = Math.max(0, Math.min(10, Number(json?.rc?.score ?? 0)));

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        essay: { score: essayScore, rubric: json?.essay?.rubric || "" },
        rc: { score: rcScore, perQuestion: json?.rc?.perQuestion || [] },
        feedback: json?.feedback || ""
      })
    };

  } catch (err) {
    console.error(err);
    return { statusCode: 500, body: JSON.stringify({ error: "Server error" }) };
  }
}
