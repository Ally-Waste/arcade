// The asset store ignores Range, so a file that has to be seeked or streamed
// is cut here: Safari and iOS (Messages' link previews among them) play an
// MP4 only from a server that answers Range with 206, and a song that cannot
// be seeked starts at 0:00 instead of its highlight.
export async function ranged(request, response) {
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(response.body, { status: response.status, headers });
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}
