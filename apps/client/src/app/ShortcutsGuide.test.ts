import { createApp, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import en from "@/shared/i18n/locales/en.json";

const sound = vi.hoisted(() => ({ toggleMuted: vi.fn() }));
vi.mock("@/shared/lib/use-sound", () => ({ useSound: () => sound }));

const theme = vi.hoisted(() => ({ cycleTheme: vi.fn() }));
vi.mock("@/shared/lib/use-theme", () => ({ useTheme: () => theme }));

import { shortcutsGuideOpen } from "@/shared/lib/use-shortcuts";
import ShortcutsGuide from "./ShortcutsGuide.vue";

const apps: Array<{ unmount: () => void }> = [];

beforeEach(() => {
  // jsdom may lack the modal dialog API: model only the open state and the close event.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  sound.toggleMuted.mockClear();
  theme.cycleTheme.mockClear();
});

afterEach(() => {
  while (apps.length > 0) apps.pop()?.unmount();
  shortcutsGuideOpen.value = false;
  document.body.innerHTML = "";
});

async function mount() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp(ShortcutsGuide);
  app.use(createI18n({ legacy: false, locale: "en", messages: { en } }));
  apps.push(app);
  app.mount(host);
  await nextTick();
  return host.querySelector<HTMLDialogElement>("dialog")!;
}

function press(init: KeyboardEventInit) {
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
  );
}

const shiftSlash = { key: "?", code: "Slash", shiftKey: true };

describe("ShortcutsGuide", () => {
  it("opens on Shift + / and closes on it again", async () => {
    const dialog = await mount();

    press(shiftSlash);
    expect(dialog.open).toBe(true);
    expect(shortcutsGuideOpen.value).toBe(true);

    press(shiftSlash);
    expect(dialog.open).toBe(false);
    expect(shortcutsGuideOpen.value).toBe(false);
  });

  it("lists the shortcuts with their keys", async () => {
    const dialog = await mount();
    press(shiftSlash);

    expect(dialog.textContent).toContain("Keyboard shortcuts");
    expect(dialog.textContent).toContain("Roll the dice");
    const keys = [...dialog.querySelectorAll("kbd")].map((k) => k.textContent);
    expect(keys).toEqual(expect.arrayContaining(["Shift", "/", "M", "T", "Space", "Enter"]));
  });

  it("opens when Settings sets the open flag", async () => {
    const dialog = await mount();

    shortcutsGuideOpen.value = true;

    expect(dialog.open).toBe(true);
  });

  it("lists the room's shortcuts", async () => {
    const dialog = await mount();
    press(shiftSlash);

    expect(dialog.textContent).toContain("In the room");
    expect(dialog.textContent).toContain("Start the game");
  });

  it("closes from the close button", async () => {
    const dialog = await mount();
    press(shiftSlash);

    dialog.querySelector<HTMLButtonElement>("button[aria-label='Close']")!.click();

    expect(dialog.open).toBe(false);
    expect(shortcutsGuideOpen.value).toBe(false);
  });

  it("turns the sound on or off with M and changes the theme with T", async () => {
    await mount();

    press({ key: "m", code: "KeyM" });
    press({ key: "t", code: "KeyT" });

    expect(sound.toggleMuted).toHaveBeenCalledOnce();
    expect(theme.cycleTheme).toHaveBeenCalledOnce();
  });

  it("keeps M and T quiet while the guide is open", async () => {
    await mount();
    press(shiftSlash);

    press({ key: "m", code: "KeyM" });
    press({ key: "t", code: "KeyT" });

    expect(sound.toggleMuted).not.toHaveBeenCalled();
    expect(theme.cycleTheme).not.toHaveBeenCalled();
  });
});
