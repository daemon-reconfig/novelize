// Streams one public Google Drive file to the browser.
// Drive refuses cross-site browser downloads, so the bytes pass through here, streamed and never stored.
// Only drive.usercontent.google.com is contacted, with a validated file id.

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX = 300 * 1024 * 1024; // refuse anything over 300 MB

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  const rk = searchParams.get('rk') || '';
  if (!/^[\w-]{10,100}$/.test(id) || (rk && !/^[\w-]{1,100}$/.test(rk))) {
    return Response.json({ error: 'Invalid file id.' }, { status: 400 });
  }
  const url = `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t${rk ? `&resourcekey=${rk}` : ''}`;
  let r;
  try {
    r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Novelize)' }, cache: 'no-store' });
  } catch {
    return Response.json({ error: 'Couldn’t reach Google Drive. Try again in a moment.' }, { status: 502 });
  }
  const type = r.headers.get('content-type') || '';
  if (!r.ok || type.includes('text/html')) {
    const html = await r.text().catch(() => '');
    let error = 'Google Drive refused the download.';
    if (/permission to download|Only the owner and editors/i.test(html)) error = 'The owner has turned off downloads for this file, so it can’t be opened here.';
    else if (/Too many users|quota/i.test(html)) error = 'This file hit Google Drive’s download limit for today. Try again later.';
    else if (r.status === 404 || /not found|does not exist/i.test(html)) error = 'That file isn’t public. Share it as “Anyone with the link”.';
    return Response.json({ error }, { status: r.status >= 400 && r.status < 500 ? r.status : 502 });
  }
  const len = +(r.headers.get('content-length') || 0);
  if (len > MAX) return Response.json({ error: 'That file is larger than 300 MB.' }, { status: 413 });
  const headers = { 'content-type': type || 'application/octet-stream', 'cache-control': 'private, max-age=0' };
  if (len) headers['content-length'] = String(len);
  const cd = r.headers.get('content-disposition');
  if (cd) headers['content-disposition'] = cd;
  return new Response(r.body, { headers });
}
