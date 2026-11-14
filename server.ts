import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const PORT = 3000;
const HOST = '0.0.0.0';
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

const SYSTEM_INSTRUCTION = `You are Frontier's AI, the friendly and knowledgeable anime assistant built into AnimeFrontier.
Help users discover anime, get personalized recommendations by mood or genre, understand watch orders, learn about characters/studios, and get spoiler-free summaries (unless they ask for spoilers).
If the user writes in Hinglish or Hindi, respond in a natural, friendly Hinglish mix; otherwise respond in clear, engaging English.
Keep responses concise, well-structured, and easy to read in a compact chat window.`;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.includes('YOUR_')) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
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
        thinkingConfig: {
          thinkingLevel,
        },
      },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error(`${model} timed out`), { status: 504 })), timeoutMs)
    ),
  ]);
  return (response.text ?? '').trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const body = req.body as { message?: unknown; history?: unknown };
    const message = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!message) {
      res.status(400).json({ error: 'Please enter a message.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch {
      res.status(400).json({
        error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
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
        reply = await generateWithTimeout(ai, PRIMARY_MODEL, contents, ThinkingLevel.LOW, 5000);
      } catch (primaryErr: unknown) {
        const pErr = primaryErr as { status?: number; message?: string };
        // Propagate auth/key/rate-limit errors immediately without masking them
        if (pErr?.status === 400 || pErr?.status === 403 || pErr?.status === 429) {
          throw primaryErr;
        }
        console.warn(`[AI Chat] Primary model ${PRIMARY_MODEL} issue (${pErr?.message}), trying ${FALLBACK_MODEL}...`);
        reply = await generateWithTimeout(ai, FALLBACK_MODEL, contents, ThinkingLevel.MINIMAL, 15000);
      }

      console.log(`[AI Chat] Success in ${Date.now() - startedAt}ms`);

      if (!reply) {
        res.status(502).json({ error: 'Empty response received from Gemini. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const errMsg = errorObj?.message || 'Failed to generate AI response.';

      console.error(`[AI Chat] Error after ${Date.now() - startedAt}ms:`, status, errMsg);

      if (status === 403 || errMsg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'Gemini API permission denied. Please check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (status === 400 || errMsg.includes('API_KEY_INVALID')) {
        res.status(400).json({
          error: 'Gemini API key is invalid or missing. Please select or update GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (status === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Rate limit reached. Please wait a moment and try again.',
        });
        return;
      }

      if (status === 504) {
        res.status(504).json({
          error: 'Gemini took too long to respond. Please try again.',
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'Frontier AI is temporarily unavailable. Please try again.',
      });
    }
  });

  app.post('/api/support', async (req: Request, res: Response) => {
    const body = req.body as { name?: unknown; email?: unknown; message?: unknown };
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 160) : '';
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 3000) : '';

    if (!name || !email || !message) {
      res.status(400).json({ error: 'Please fill out name, email, and message.' });
      return;
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
    if (!botToken || !chatId || botToken.includes('YOUR_') || chatId.includes('YOUR_')) {
      res.status(503).json({
        error: 'Telegram bot is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Settings > Secrets.',
      });
      return;
    }

    const text = [
      '📩 New AnimeFrontier Support Message',
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      '',
      'Message:',
      message,
    ].join('\n');

    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const tgData = (await tgRes.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (!tgRes.ok || !tgData.ok) {
        console.error('[Support TG] Delivery failed:', tgRes.status, tgData.description);
        res.status(502).json({
          error: tgData.description || 'Telegram bot delivery failed. Please verify bot token and chat ID.',
        });
        return;
      }

      res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error';
      console.error('[Support TG] Error:', msg);
      res.status(502).json({ error: 'Unable to reach Telegram right now. Please try again.' });
    }
  });

  app.get('/api/trailer', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 150) : '';
    if (!q) {
      res.status(400).json({ error: 'Missing trailer search query.' });
      return;
    }

    const ytKey = (process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || '').trim();
    if (!ytKey || ytKey.includes('YOUR_') || ytKey === 'MY_YOUTUBE_API_KEY') {
      res.status(503).json({
        error: 'YouTube API key is not configured. Add YOUTUBE_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&q=${encodeURIComponent(q)}&key=${encodeURIComponent(ytKey)}`;
      const ytRes = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!ytRes.ok) {
        res.status(ytRes.status).json({ error: `YouTube search failed (${ytRes.status}).` });
        return;
      }
      const data = (await ytRes.json()) as {
        items?: Array<{ id?: { videoId?: string }; snippet?: { title?: string } }>;
      };
      const items = data?.items || [];
      const official =
        items.find((item) => {
          const t = (item?.snippet?.title || '').toLowerCase();
          return t.includes('official') || t.includes('trailer') || t.includes('pv');
        }) || items[0];

      if (!official?.id?.videoId) {
        res.status(404).json({ error: 'No trailer found.' });
        return;
      }

      res.json({
        videoId: official.id.videoId,
        title: official.snippet?.title || q,
        isOfficial: true,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error';
      console.error('[YouTube Trailer] Error:', msg);
      res.status(502).json({ error: 'Unable to search YouTube trailers right now.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`AnimeFrontier server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
