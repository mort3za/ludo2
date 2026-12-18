import { createApp, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";
import { syncServerClock } from "@/shared/lib/server-clock";

afterEach(() => {
  syncServerClock(0, 0);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetModules();
  document.body.innerHTML = "";
});

/** Mount the production build of TurnTimer (the dev build hides the timer). */
async function mountTimer(deadline: number) {
  vi.stubEnv("DEV", false);
  const { default: TurnTimer } = await import("./TurnTimer.vue");
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({ render: () => h(TurnTimer, { deadline }) });
  app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
  app.mount(host);
  await nextTick();
  return host;
}

describe("TurnTimer", () => {
  it("counts down on the server clock, not the device clock", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    syncServerClock(110_000, 100_000); // device clock 10 s behind the server

    // Server deadline 30 s after server-now.
    const host = await mountTimer(140_000);

    expect(host.textContent).toContain("30");
    expect(host.textContent).not.toContain("40");
  });
});
