// Lists one level of a public Google Drive folder.
// Drive's folder page can't be read cross-origin from the browser, so this route does it server-side.
// It only ever talks to drive.google.com with a validated folder id; it is not a general proxy.

export const dynamic = 'force-dynamic';

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const rk = searchParams.get('rk') || '';
  if (!/^[\w-]{10,100}$/.test(id) || (rk && !/^[\w-]{1,100}$/.test(rk))) {
    return Response.json({ error: 'That doesn’t look like a Google Drive folder link.' }, { status: 400 });
  }
  const url = `https://drive.google.com/embeddedfolderview?id=${id}${rk ? `&resourcekey=${rk}` : ''}`;
  let r;
  try {
    r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Novelize folder reader)' }, cache: 'no-store' });
  } catch {
    return Response.json({ error: 'Couldn’t reach Google Drive. Try again in a moment.' }, { status: 502 });
  }
  if (!r.ok) {
    return Response.json(
      { error: r.status === 404 || r.status === 401 || r.status === 403 ? 'That folder isn’t public. In Google Drive, set sharing to “Anyone with the link”.' : `Google Drive answered ${r.status}.` },
      { status: r.status === 404 || r.status === 401 || r.status === 403 ? 404 : 502 }
    );
  }
  const html = await r.text();
  const name = decode((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '').trim();
  const items = [];
  const re = /<div class="flip-entry" id="entry-([\w-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]*)<\/div>/g;
  let m;
  while ((m = re.exec(html))) items.push({ id: m[1], name: decode(m[3]).trim(), folder: /\/folders\//.test(m[2]) });
  return Response.json({ name, items }, { headers: { 'cache-control': 'public, s-maxage=120, stale-while-revalidate=600' } });
}
