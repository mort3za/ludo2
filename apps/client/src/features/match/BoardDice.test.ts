import { createApp, h, nextTick, reactive, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";

const sound = vi.hoisted(() => ({
  play: null as null | ((start: { audibleAt: number } | null) => void),
}));

vi.mock("@/shared/lib/use-sound", () => ({
  playSound: () =>
    new Promise<{ audibleAt: number } | null>((resolve) => {
      sound.play = resolve;
    }),
}));

import BoardDice from "./BoardDice.vue";

interface FakeAnimation {
  startTime: number | null;
  onfinish: (() => void) | null;
  cancel: () => void;
}
let started: FakeAnimation[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  sound.play = null;
  started = [];
  // jsdom has no Web Animations; record what would run instead.
  HTMLElement.prototype.animate = function () {
    const a: FakeAnimation = {
      startTime: null,
      onfinish: null,
      cancel: () => {},
    };
    started.push(a);
    return a as unknown as Animation;
  };
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function mount() {
  const props = reactive({
    value: null as number | null,
    rollNonce: 0,
    canRoll: false,
  });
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
  it("starts the throw at the moment the sound comes out of the speaker", async () => {
    const props = await mount();
    props.rollNonce++;
    await flush();
    expect(started).toHaveLength(0);

    sound.play!({ audibleAt: 1234.5 });
    await flush();

    expect(started.length).toBeGreaterThan(0);
    for (const a of started) expect(a.startTime).toBe(1234.5);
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
    for (const a of started) expect(a.startTime).toBeNull();
  });

  it("stops shaking when it may roll again with no throw (the roll was lost)", async () => {
    const props = await mount();
    props.canRoll = true;
    await nextTick();
    document.querySelector<HTMLButtonElement>(".dice")!.click();
    props.canRoll = false; // the roll is pending
    await nextTick();
    expect(document.querySelector(".dice--shaking")).not.toBeNull();

    props.canRoll = true; // the server answered without a `rolled`
    await nextTick();

    expect(document.querySelector(".dice--shaking")).toBeNull();
    expect(document.querySelector(".dice__window")).toBeNull();
  });

  it("keeps shaking when it may roll again after `rolled` (the throw waits for its sound)", async () => {
    const props = await mount();
    props.canRoll = true;
    await nextTick();
    document.querySelector<HTMLButtonElement>(".dice")!.click();
    props.canRoll = false;
    await nextTick();

    props.rollNonce++; // `rolled` arrived
    await nextTick();
    props.canRoll = true; // e.g. a six with no legal move: roll again
    await nextTick();

    expect(document.querySelector(".dice--shaking")).not.toBeNull();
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

describe("BoardDice roll from the keyboard", () => {
  async function mountWithRef(canRoll: boolean) {
    const dice = ref<{ roll: () => void } | null>(null);
    const rolls: number[] = [];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const app = createApp({
      render: () =>
        h(BoardDice, {
          ref: dice,
          value: null,
          canRoll,
          onRoll: () => rolls.push(1),
        }),
    });
    app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
    app.mount(host);
    await nextTick();
    return { dice, rolls };
  }

  it("rolls and shakes like a tap", async () => {
    const { dice, rolls } = await mountWithRef(true);

    dice.value!.roll();
    await nextTick();

    expect(rolls).toHaveLength(1);
    expect(document.querySelector(".dice--shaking")).not.toBeNull();
  });

  it("does nothing when it may not roll", async () => {
    const { dice, rolls } = await mountWithRef(false);

    dice.value!.roll();
    await nextTick();

    expect(rolls).toHaveLength(0);
    expect(document.querySelector(".dice--shaking")).toBeNull();
  });
});
