// A WebSocket to a room that reconnects on its own. Conference Wi-Fi drops,
// and phones that sleep or switch apps keep sockets that look open but are
// dead, so a ping every few seconds proves the line is live.

import { BASE } from "./base.js";

const PING_EVERY = 3000;
const DEAD_AFTER = 8000;

export const PING = '{"t":"ping"}';
export const PONG = '{"t":"pong"}';

export function connectRoom(code, params, { onMessage, onStatus }) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${proto}//${location.host}${BASE}api/rooms/${code}/ws?${new URLSearchParams(params)}`;
  let ws = null;
  let retry = 0;
  let closed = false;
  let heard = 0;
  const queue = [];

  function open() {
    ws = new WebSocket(url);
    heard = Date.now();
    ws.onopen = () => {
      retry = 0;
      onStatus?.("open");
      while (queue.length) ws.send(queue.shift());
    };
    ws.onmessage = (e) => {
      heard = Date.now();
      if (e.data === PONG) return;
      try {
        onMessage(JSON.parse(e.data));
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = (e) => {
      onStatus?.("closed", e);
      if (closed || e.code === 4000 || e.code === 4001) return;
      setTimeout(open, Math.min(4000, 250 * 2 ** retry++));
    };
  }
  open();

  function revive() {
    if (closed || Date.now() - heard < DEAD_AFTER) return;
    const dead = ws;
    dead.onclose = dead.onmessage = dead.onopen = null;
    dead.close();
    onStatus?.("closed", { code: 1006 });
    open();
  }
  setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send(PING);
    revive();
  }, PING_EVERY);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ws.readyState === WebSocket.OPEN) ws.send(PING);
    setTimeout(revive, 1500);
  });

  return {
    send(data) {
      const s = JSON.stringify(data);
      if (ws.readyState === WebSocket.OPEN) ws.send(s);
      else if (queue.length < 20) queue.push(s);
    },
    get ready() {
      return ws.readyState === WebSocket.OPEN;
    },
    close() {
      closed = true;
      ws.close();
    },
  };
}

export const ROLE_INFO = {
  driver: { title: "Driver", short: "Steer with your phone", blurb: "Your phone is the steering wheel. Hold it in both hands and turn it; the big screen shows the road." },
  dispatch: { title: "Dispatcher", short: "Draw the truck's route", blurb: "Plan the route on the map: queue up to three stops, slot in the dump before the trailer overfills, chase rush orders and re-plan round roadworks. Radio ahead to turn a red light green." },
  arm: { title: "Technician", short: "Grab trash at stops", blurb: "Time each grab on the meter: green pays extra, red pays half. Level dumpsters, pull compactors, leave red-flagged hazards." },
  service: { title: "Customer Service", short: "Answer residents fast", blurb: "Answer residents and property managers before they give up. Kind, helpful replies win. Warn the street when residents are in the truck's way." },
  coordinator: { title: "Coordinator", short: "Route plus customer replies", blurb: "Dispatch and customer service in one: plan the route on the map, answer customers, call lights green and warn residents out of the road." },
};
