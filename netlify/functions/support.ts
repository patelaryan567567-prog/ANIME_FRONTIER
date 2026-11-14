export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  let body: { name?: unknown; email?: unknown; message?: unknown } = {};
  try {
    body = (await req.json()) as { name?: unknown; email?: unknown; message?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 160) : '';
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 3000) : '';

  if (!name || !email || !message) {
    return Response.json({ error: 'Please fill out name, email, and message.' }, { status: 400 });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId || botToken.includes('YOUR_') || chatId.includes('YOUR_')) {
    return Response.json(
      { error: 'Telegram bot is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Netlify Environment Variables.' },
      { status: 503 }
    );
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
      return Response.json(
        { error: tgData.description || 'Telegram bot delivery failed. Please verify bot token and chat ID.' },
        { status: 502 }
      );
    }

    return Response.json({ ok: true });
  } catch {
    return Response.json(
      { error: 'Unable to reach Telegram right now. Please try again.' },
      { status: 502 }
    );
  }
}
