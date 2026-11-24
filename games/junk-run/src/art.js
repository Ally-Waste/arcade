// The art data, fetched after the page shell is up: loadArt(onProgress) downloads and decodes the art file once
// (onProgress gets 0..1 as bytes arrive) and artData() hands it to the city when the scene is built. Nothing here
// runs at import, so node tests can import the modules that re-export it.
import { decodeArt } from "./art-format.js";

let art = null;
let pending = null;
export const artData = () => art;

export function loadArt(onProgress = () => {}) {
  pending ??= fetchArt(onProgress).then((a) => (art = a));
  return pending;
}

async function fetchArt(onProgress) {
  const res = await fetch(new URL("./data/art.bin.gz", import.meta.url));
  if (!res.ok) throw new Error(`art: HTTP ${res.status}`);
  const length = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    chunks.push(r.value);
    received += r.value.length;
    if (length) onProgress(Math.min(0.95, received / length));
  }
  let bytes = new Uint8Array(received);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  // Served as raw gzip; a host that decodes it on the way leaves the JRD1 bytes.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const decoded = decodeArt(bytes);
  onProgress(1);
  return decoded;
}
