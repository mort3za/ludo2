import { createApp, h, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GAME_OPTIONS } from "@ludo/shared";
import type { GameState, LobbyPlayer, ServerMessage } from "@ludo/shared";

let onMessage: (msg: ServerMessage) => void = () => {};
const createWsConnection = vi.fn(() => ({
  status: ref("connected"),
  onMessage: (handler: (msg: ServerMessage) => void) => (onMessage = handler),
  send: vi.fn(),
  close: vi.fn(),
}));
let resolveRefresh: (auth: { token: string }) => void = () => {};
const push = vi.fn();
const setResult = vi.fn();

vi.mock("@/shared/lib/ws", () => ({ createWsConnection }));
vi.mock("@/shared/api/client", () => ({
  ApiError: class ApiError extends Error {},
  guestLogin: vi.fn(),
  refreshToken: () => new Promise((resolve) => (resolveRefresh = resolve)),
}));
vi.mock("@/stores/session", () => ({
  useSessionStore: () => ({ token: "tok", playerId: "p1", login: vi.fn(), logout: vi.fn() }),
}));
vi.mock("@/stores/game-result", () => ({ useGameResultStore: () => ({ setResult }) }));
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/shared/lib/use-player-name", () => ({ usePlayerName: () => ({ playerName: ref("") }) }));
vi.mock("@/shared/ui", () => ({
  DButton: { render: () => h("button") },
  DCard: { render: () => h("div") },
}));
vi.mock("@/features/match/ReconnectBanner.vue", () => ({ default: { render: () => null } }));

const { default: RoomPage } = await import("./RoomPage.vue");

describe("RoomPage", () => {
  it("does not open a socket when the page is left before the token refresh ends", async () => {
    const app = createApp({ render: () => h(RoomPage, { roomId: "room-1" }) });
    app.mount(document.createElement("div"));

    // Leave the page while the (slow) token refresh is still in flight.
    app.unmount();
    resolveRefresh({ token: "tok2" });
    await new Promise((r) => setTimeout(r, 0));

    // Nothing would ever close a socket opened now.
    expect(createWsConnection).not.toHaveBeenCalled();
  });

  it("opens the result when the link is opened after the game has ended", async () => {
    const app = createApp({ render: () => h(RoomPage, { roomId: "room-1" }) });
    app.mount(document.createElement("div"));
    resolveRefresh({ token: "tok2" });
    await vi.waitFor(() => expect(createWsConnection).toHaveBeenCalled());
    const finished = {
      status: "finished",
      standings: [2, 1],
      seats: [],
      tokens: [],
    } as unknown as GameState;

    // The room is in post-game, so no lobby comes — only the final state.
    onMessage({ type: "state", state: finished });

    expect(setResult).toHaveBeenCalledWith(finished);
    expect(push).toHaveBeenCalledWith({ name: "post-game", params: { roomId: "room-1" } });
    app.unmount();
  });

  it("takes the room's keyboard shortcuts, by the same rules as the buttons", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const app = createApp({ render: () => h(RoomPage, { roomId: "room-1" }) });
    app.mount(host);
    resolveRefresh({ token: "tok2" });
    await vi.waitFor(() => expect(createWsConnection).toHaveBeenCalled());
    const { send } = createWsConnection.mock.results.at(-1)!.value;
    const player = (playerId: string, ready: boolean) =>
      ({ playerId, name: playerId, isBot: false, ready, connected: true }) as LobbyPlayer;
    const lobby = (players: LobbyPlayer[]) =>
      onMessage({
        type: "lobby",
        players,
        ownerId: "p1",
        capacity: 2,
        options: DEFAULT_GAME_OPTIONS,
      } as ServerMessage);
    const press = (code: string) => {
      const event = new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event;
    };

    // The room is full and p2 is not ready: no robot, no start.
    lobby([player("p1", true), player("p2", false)]);
    await nextTick();
    expect(press("KeyB").defaultPrevented).toBe(false);
    expect(press("KeyS").defaultPrevented).toBe(false);
    expect(send).not.toHaveBeenCalled();

    press("KeyR");
    expect(send).toHaveBeenLastCalledWith({ type: "ready" });

    lobby([player("p1", true), player("p2", true)]);
    await nextTick();
    press("KeyS");
    expect(send).toHaveBeenLastCalledWith({ type: "start" });

    lobby([player("p1", true)]);
    await nextTick();
    press("KeyB");
    expect(send).toHaveBeenLastCalledWith({ type: "add_bot" });
    app.unmount();
  });
});
