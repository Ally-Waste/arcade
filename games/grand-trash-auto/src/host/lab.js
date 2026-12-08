// The big screen's side of the test lab (see tools/README.md): saving a
// shift as a trace, playing one back, recording webcam clips and playing
// those back in place of the camera. All of it is switched on from the
// address bar, and the files live with the server on this machine.

import { toTrace } from "../game/trace.js";
import { BASE } from "../shared/base.js";

export const params = new URLSearchParams(location.search);
// ?lab on its own just exposes the page's insides to test scripts.
export const labOn = import.meta.env.DEV || ["lab", "replay", "cam", "seed"].some((k) => params.has(k));

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");

// Save the shift so far. Returns where it went.
export async function saveTrace(sim, name = `trace-${stamp()}`, extra = {}) {
  const body = JSON.stringify(toTrace(sim, { savedAt: new Date().toISOString(), ...extra }));
  try {
    const r = await fetch(`${BASE}__lab/traces/${name}`, { method: "POST", body });
    if (r.ok) return (await r.json()).saved;
  } catch {
    // Not on the machine that runs the server: hand the file to the browser.
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([body], { type: "application/json" })), download: `${name}.json` });
  a.click();
  return `${name}.json (downloaded)`;
}

export const loadTrace = (name) => fetch(`${BASE}__lab/traces/${name}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`no trace called ${name}`))));

export const clipUrl = (name) => `${BASE}__lab/clips/${name}`;

// Record what the webcam sees, to test the hand tracking on later.
let recorder = null;
export function toggleClip(video, done) {
  if (recorder) return recorder.stop(), (recorder = null), false;
  if (!video.srcObject) return null;
  const parts = [];
  recorder = new MediaRecorder(video.srcObject, { mimeType: "video/webm" });
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = async () => {
    const name = `clip-${stamp()}`;
    const r = await fetch(`${BASE}__lab/clips/${name}`, { method: "POST", body: new Blob(parts, { type: "video/webm" }) }).catch(() => null);
    done(r?.ok ? (await r.json()).saved : null);
  };
  recorder.start();
  return true;
}
