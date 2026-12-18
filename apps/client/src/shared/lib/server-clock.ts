/**
 * The server's clock as seen from this device. Turn deadlines are server epoch
 * times; a device whose clock is off would count them down wrong. Every
 * message that carries a deadline also carries `serverNow`, and the socket
 * syncs the offset the moment such a message arrives.
 *
 * The offset includes the one-way network delay, so the countdown can show a
 * few milliseconds too much — far less than a wrong device clock.
 */
let offsetMs = 0;

export function syncServerClock(serverNow: number, localNow = Date.now()): void {
  offsetMs = serverNow - localNow;
}

export function serverClockNow(localNow = Date.now()): number {
  return localNow + offsetMs;
}
