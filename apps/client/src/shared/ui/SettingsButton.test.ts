import { createApp, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";
import { shortcutsGuideOpen } from "@/shared/lib/use-shortcuts";

vi.mock("@/shared/lib/use-sound", () => ({
  useSound: () => ({
    muted: false,
    toggleMuted: vi.fn(),
    pack: "cinematic",
    packs: ["cinematic"],
    setPack: vi.fn(),
  }),
}));

import SettingsButton from "./SettingsButton.vue";

afterEach(() => {
  shortcutsGuideOpen.value = false;
  document.body.innerHTML = "";
});

describe("SettingsButton", () => {
  it("swaps the popover for the shortcuts guide", async () => {
    const hidePopover = vi.fn();
    HTMLElement.prototype.hidePopover = hidePopover;
    const host = document.body.appendChild(document.createElement("div"));
    const app = createApp(SettingsButton);
    app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
    app.mount(host);
    await nextTick();

    const row = host.querySelector<HTMLButtonElement>("[data-testid='settings-shortcuts']")!;
    expect(row.textContent).toContain("Keyboard shortcuts");
    row.click();

    expect(hidePopover).toHaveBeenCalledOnce();
    expect(shortcutsGuideOpen.value).toBe(true);
    app.unmount();
  });
});
