export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const urlObj = new URL(req.url);
  const q = (urlObj.searchParams.get('q') || '').trim().slice(0, 150);
  if (!q) {
    return Response.json({ error: 'Missing trailer search query.' }, { status: 400 });
  }

  const ytKey = (process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || '').trim();
  if (!ytKey || ytKey.includes('YOUR_') || ytKey === 'MY_YOUTUBE_API_KEY') {
    return Response.json(
      { error: 'YouTube API key is not configured. Add YOUTUBE_API_KEY in Netlify Environment Variables.' },
      { status: 503 }
    );
  }

  try {
    const ytUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&q=${encodeURIComponent(q)}&key=${encodeURIComponent(ytKey)}`;
    const ytRes = await fetch(ytUrl, { signal: AbortSignal.timeout(5000) });
    if (!ytRes.ok) {
      return Response.json({ error: `YouTube search failed (${ytRes.status}).` }, { status: ytRes.status });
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
      return Response.json({ error: 'No trailer found.' }, { status: 404 });
    }

    return Response.json({
      videoId: official.id.videoId,
      title: official.snippet?.title || q,
      isOfficial: true,
    });
  } catch {
    return Response.json(
      { error: 'Unable to search YouTube trailers right now.' },
      { status: 502 }
    );
  }
}
