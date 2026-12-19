import { createApp, h, nextTick, reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";

const sound = vi.hoisted(() => ({
  play: null as null | ((el: HTMLAudioElement | null) => void),
  preloaded: [] as string[],
}));

vi.mock("@/shared/lib/use-sound", () => ({
  playSound: () =>
    new Promise<HTMLAudioElement | null>((resolve) => {
      sound.play = resolve;
    }),
  preloadSound: (name: string) => sound.preloaded.push(name),
}));

import BoardDice from "./BoardDice.vue";

interface FakeAnimation {
  currentTime: number | null;
  onfinish: (() => void) | null;
  cancel: () => void;
}
let started: FakeAnimation[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  sound.play = null;
  sound.preloaded = [];
  started = [];
  // jsdom has no Web Animations; record what would run instead.
  HTMLElement.prototype.animate = function () {
    const a: FakeAnimation = { currentTime: null, onfinish: null, cancel: () => {} };
    started.push(a);
    return a as unknown as Animation;
  };
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function mount() {
  const props = reactive({ value: null as number | null, rollNonce: 0, canRoll: false });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({ render: () => h(BoardDice, props) });
  app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
  app.mount(host);
  await nextTick();
  return props;
}

/** Let the throw's awaits (sound, render) run. */
async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await nextTick();
}

describe("BoardDice throw and sound", () => {
  it("loads the dice sound when it mounts", async () => {
    await mount();
    expect(sound.preloaded).toEqual(["diceRoll"]);
  });

  it("starts the throw when the sound plays, at the sound's time", async () => {
    const props = await mount();
    props.rollNonce++;
    await flush();
    expect(started).toHaveLength(0);

    sound.play!({ currentTime: 0.03 } as HTMLAudioElement);
    await flush();

    expect(started.length).toBeGreaterThan(0);
    for (const a of started) expect(a.currentTime).toBe(30);
  });

  it("starts the throw on its own clock when the sound does not start in time", async () => {
    const props = await mount();
    props.rollNonce++;
    await flush();
    vi.advanceTimersByTime(149);
    await flush();
    expect(started).toHaveLength(0);

    vi.advanceTimersByTime(1);
    await flush();

    expect(started.length).toBeGreaterThan(0);
    for (const a of started) expect(a.currentTime).toBeNull();
  });

  it("holds the value until the throw lands", async () => {
    const props = await mount();
    props.rollNonce++;
    await flush();
    sound.play!(null);
    await flush();

    props.value = 4;
    await nextTick();
    expect(document.querySelector(".dice__window")).not.toBeNull();

    started[0]!.onfinish!();
    await nextTick();
    expect(document.querySelector(".dice__window")).toBeNull();
    expect(document.querySelectorAll(".dice__svg circle")).toHaveLength(4);
  });
});
