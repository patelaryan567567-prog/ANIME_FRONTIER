import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

const SYSTEM_INSTRUCTION = `You are Frontier's AI, the friendly and knowledgeable anime assistant built into AnimeFrontier.
Help users discover anime, get personalized recommendations by mood or genre, understand watch orders, learn about characters/studios, and get spoiler-free summaries (unless they ask for spoilers).
If the user writes in Hinglish or Hindi, respond in a natural, friendly Hinglish mix; otherwise respond in clear, engaging English.
Keep responses concise, well-structured, and easy to read in a compact chat window.`;

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.includes('YOUR_')) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({ apiKey });
}

async function generateWithTimeout(
  ai: GoogleGenAI,
  model: string,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  thinkingLevel: ThinkingLevel,
  timeoutMs: number
): Promise<string> {
  const response = await Promise.race([
    ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        thinkingConfig: { thinkingLevel },
      },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error(`${model} timed out`), { status: 504 })), timeoutMs)
    ),
  ]);
  return (response.text ?? '').trim();
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  let body: { message?: unknown; history?: unknown } = {};
  try {
    body = (await req.json()) as { message?: unknown; history?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return Response.json({ error: 'Please enter a message.' }, { status: 400 });
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return Response.json(
      { error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Netlify Environment Variables.' },
      { status: 400 }
    );
  }

  const rawHistory = Array.isArray(body?.history) ? (body.history as ChatTurn[]) : [];
  const formattedHistory = rawHistory
    .filter(
      (turn): turn is ChatTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'model') &&
        typeof turn.text === 'string' &&
        turn.text.trim().length > 0
    )
    .slice(-14)
    .map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text.trim() }],
    }));

  while (formattedHistory.length > 0 && formattedHistory[0].role !== 'user') {
    formattedHistory.shift();
  }

  const contents = [
    ...formattedHistory,
    { role: 'user' as const, parts: [{ text: message }] },
  ];

  try {
    let reply = '';
    try {
      reply = await generateWithTimeout(ai, PRIMARY_MODEL, contents, ThinkingLevel.LOW, 4500);
    } catch (primaryErr: unknown) {
      const pErr = primaryErr as { status?: number };
      if (pErr?.status === 400 || pErr?.status === 403 || pErr?.status === 429) {
        throw primaryErr;
      }
      reply = await generateWithTimeout(ai, FALLBACK_MODEL, contents, ThinkingLevel.MINIMAL, 4800);
    }

    if (!reply) {
      return Response.json({ error: 'Empty response received from Gemini. Please try again.' }, { status: 502 });
    }

    return Response.json({ reply });
  } catch (err: unknown) {
    const errorObj = err as { status?: number; message?: string };
    const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
    const errMsg = errorObj?.message || 'Failed to generate AI response.';

    if (status === 403 || errMsg.includes('PERMISSION_DENIED')) {
      return Response.json(
        { error: 'Gemini API permission denied. Please check your GEMINI_API_KEY in Netlify Environment Variables.' },
        { status: 403 }
      );
    }
    if (status === 400 || errMsg.includes('API_KEY_INVALID')) {
      return Response.json(
        { error: 'Gemini API key is invalid or missing. Please check GEMINI_API_KEY in Netlify Environment Variables.' },
        { status: 400 }
      );
    }
    if (status === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
      return Response.json(
        { error: 'Rate limit reached. Please wait a moment and try again.' },
        { status: 429 }
      );
    }
    if (status === 504) {
      return Response.json(
        { error: 'Gemini took too long to respond. Please try again.' },
        { status: 504 }
      );
    }

    return Response.json(
      { error: 'Frontier AI is temporarily unavailable. Please try again.' },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  }
}
