import { createApp, defineComponent, h } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shortcutsGuideOpen, useShortcuts, type Shortcuts } from "./use-shortcuts";

const apps: Array<{ unmount: () => void }> = [];

afterEach(() => {
  while (apps.length > 0) apps.pop()?.unmount();
  shortcutsGuideOpen.value = false;
  document.body.innerHTML = "";
});

function listen(shortcuts: Shortcuts, options?: { whileGuideOpen?: boolean }) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp(
    defineComponent({
      setup() {
        useShortcuts(shortcuts, options);
        return () => h("div");
      },
    }),
  );
  apps.push(app);
  app.mount(host);
  return app;
}

/** Press a key on `target` (the body by default); returns the event to read `defaultPrevented`. */
function press(init: KeyboardEventInit, target: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("useShortcuts", () => {
  it("runs the handler for the key's code and prevents the default action", () => {
    const roll = vi.fn();
    listen({ Space: roll });

    const event = press({ key: " ", code: "Space" });

    expect(roll).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("matches letters by the physical key, so other layouts work", () => {
    const mute = vi.fn();
    listen({ KeyM: mute });

    press({ key: "پ", code: "KeyM" });

    expect(mute).toHaveBeenCalledOnce();
  });

  it("names Shift + / as ? on any layout", () => {
    const guide = vi.fn();
    listen({ "?": guide });

    press({ key: "?", code: "Slash", shiftKey: true });
    press({ key: "؟", code: "Slash", shiftKey: true });
    press({ key: "?", code: "Minus", shiftKey: true });

    expect(guide).toHaveBeenCalledTimes(3);
  });

  it("leaves the key to the browser when the handler returns false", () => {
    listen({ Space: () => false });

    expect(press({ key: " ", code: "Space" }).defaultPrevented).toBe(false);
  });

  it("ignores keys typed in a text field, but not on a checkbox", () => {
    const mute = vi.fn();
    listen({ KeyM: mute });
    const text = document.body.appendChild(document.createElement("input"));
    const textarea = document.body.appendChild(document.createElement("textarea"));
    const checkbox = document.body.appendChild(document.createElement("input"));
    checkbox.type = "checkbox";

    press({ key: "m", code: "KeyM" }, text);
    press({ key: "m", code: "KeyM" }, textarea);
    expect(mute).not.toHaveBeenCalled();

    press({ key: "m", code: "KeyM" }, checkbox);
    expect(mute).toHaveBeenCalledOnce();
  });

  it("ignores modifier chords, Shift on other keys and held-key repeats", () => {
    const mute = vi.fn();
    listen({ KeyM: mute });

    press({ key: "m", code: "KeyM", ctrlKey: true });
    press({ key: "m", code: "KeyM", metaKey: true });
    press({ key: "m", code: "KeyM", altKey: true });
    press({ key: "M", code: "KeyM", shiftKey: true });
    press({ key: "m", code: "KeyM", repeat: true });

    expect(mute).not.toHaveBeenCalled();
  });

  it("waits while the guide is open, except for the guide's own key", () => {
    const mute = vi.fn();
    const guide = vi.fn();
    listen({ KeyM: mute });
    listen({ "?": guide }, { whileGuideOpen: true });
    shortcutsGuideOpen.value = true;

    press({ key: "m", code: "KeyM" });
    press({ key: "?", code: "Slash", shiftKey: true });

    expect(mute).not.toHaveBeenCalled();
    expect(guide).toHaveBeenCalledOnce();
  });

  it("stops listening when the component unmounts", () => {
    const mute = vi.fn();
    listen({ KeyM: mute });
    apps.pop()?.unmount();

    press({ key: "m", code: "KeyM" });

    expect(mute).not.toHaveBeenCalled();
  });
});
