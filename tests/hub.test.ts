import { it, expect } from "vitest";
import { Hub } from "../cloud/app/hub.ts";
const frame = (seq: number) => ({
  seq,
  body: JSON.stringify({ type: "ball", seq }),
});
class Socket {
  bufferedAmount = 0;
  cursor = 0;
  code = 0;
  messages: (number | string)[] = [];
  send(text: string) {
    const m = JSON.parse(text);
    this.messages.push(m.seq ?? m.type);
  }
  close(code: number) {
    this.code = code;
  }
  serializeAttachment(value: number) {
    this.cursor = value;
  }
}
it("buffers an overlapping commit during D1 replay and sends each sequence exactly once", async () => {
  const socket = new Socket();
  const hub = new Hub(
    () => 4,
    async function* (from, through) {
      expect([from, through]).toEqual([2, 4]);
      yield frame(3);
      hub.publish(frame(4));
      hub.publish(frame(5));
      yield frame(4);
    },
    false,
  );
  await hub.join(socket, 2);
  hub.publish(frame(5));
  hub.publish(frame(6));
  expect(socket.messages).toEqual([3, 4, 5, "ready", 6]);
  expect(socket.cursor).toBe(6);
});
it("recovers an unbroadcast commit from the surviving socket cursor", async () => {
  const socket = new Socket();
  const original = new Hub(
    () => 10,
    async function* () {},
    false,
  );
  await original.join(socket, 10);
  original.publish(frame(11));
  const restored = new Hub(
    () => 12,
    async function* (seq, high) {
      for (let i = seq + 1; i <= high; i++) yield frame(i);
    },
    false,
  );
  await restored.join(socket, socket.cursor);
  restored.publish(frame(13));
  expect(socket.messages).toEqual(["ready", 11, 12, "ready", 13]);
});
it("disconnects lagging peers without disrupting healthy ones", async () => {
  const slow = new Socket(),
    good = new Socket();
  const hub = new Hub(
    () => 0,
    async function* () {},
    false,
  );
  await hub.join(slow, 0);
  await hub.join(good, 0);
  slow.bufferedAmount = 300000;
  hub.publish(frame(1));
  expect(slow.code).toBe(1013);
  expect(good.messages).toEqual(["ready", 1]);
});
it("rejects gaps, stale future cursors and replay buffer overflow", async () => {
  const gap = new Socket(),
    future = new Socket(),
    slow = new Socket();
  const hub = new Hub(
    () => 3,
    async function* (since) {
      if (since === 0) for (let i = 4; i <= 68; i++) hub.publish(frame(i));
      yield frame(3);
    },
    false,
  );
  await hub.join(gap, 1);
  await hub.join(future, 4);
  await hub.join(slow, 0);
  expect([gap.code, future.code, slow.code]).toEqual([1013, 1008, 1013]);
  expect(gap.messages).toEqual([]);
});
