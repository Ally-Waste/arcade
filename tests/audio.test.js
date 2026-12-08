import test from "node:test";
import assert from "node:assert/strict";
import { GameAudio } from "../src/game/audio.js";

const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
const node = () => ({ gain: param(), frequency: param(), connect: (next) => next ?? node() });

// The parts of AudioContext that GameAudio touches. It starts suspended, as a
// browser leaves a context made without a gesture.
class FakeContext {
  static made = 0;
  constructor() {
    FakeContext.made++;
    this.state = "suspended";
    this.listeners = [];
    this.destination = node();
    this.currentTime = 0;
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  suspend() {
    this.state = "suspended";
    return Promise.resolve();
  }
  addEventListener(type, fn) {
    if (type === "statechange") this.listeners.push(fn);
  }
  interrupt() {
    this.state = "interrupted";
    this.listeners.forEach((fn) => fn());
  }
  createGain = node;
  createBiquadFilter = node;
  createAnalyser = node;
}

globalThis.window = { AudioContext: FakeContext };
globalThis.document = { hidden: false };

test("no audio context exists until the first gesture", () => {
  const before = FakeContext.made;
  const audio = new GameAudio();
  assert.equal(audio.context, null);
  audio.update(0, "ready");
  assert.equal(FakeContext.made, before);
});

test("the first gesture creates and resumes the context and records its event", () => {
  const audio = new GameAudio();
  audio.unlock("touchend");
  assert.equal(audio.context.state, "running");
  assert.equal(audio.unlockedBy, "touchend");
});

test("a later gesture reuses the context and resumes it from iOS's interrupted state", () => {
  const audio = new GameAudio();
  audio.unlock("pointerup");
  const context = audio.context;
  document.hidden = true;
  context.interrupt();
  assert.equal(context.state, "interrupted");
  audio.unlock("pointerup");
  assert.equal(audio.context, context);
  assert.equal(context.state, "running");
  document.hidden = false;
});

test("an interruption while the page is visible resumes on its own", () => {
  const audio = new GameAudio();
  audio.unlock("click");
  audio.context.interrupt();
  assert.equal(audio.context.state, "running");
});

test("hiding the tab suspends sound and showing it resumes", () => {
  const audio = new GameAudio();
  audio.unlock("click");
  audio.setHidden(true);
  assert.equal(audio.context.state, "suspended");
  audio.setHidden(false);
  assert.equal(audio.context.state, "running");
});
