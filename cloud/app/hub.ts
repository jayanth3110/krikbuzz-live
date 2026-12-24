// One cursor per connection. Only the browser knows what it has actually applied.
interface Socket {
  bufferedAmount: number;
  send(message: string): void;
  close(code: number, reason: string): void;
  serializeAttachment(value: number): void;
}
type Frame = { seq: number; body: string };
type Peer = { sent: number; pending: Frame[] | null };
export class Hub {
  private peers = new Map<Socket, Peer>();
  constructor(
    private high: () => number,
    private read: (after: number, through: number) => AsyncIterable<Frame>,
    private fixture: boolean,
  ) {}
  remove(ws: Socket) {
    this.peers.delete(ws);
  }
  private drop(ws: Socket) {
    this.remove(ws);
    try {
      ws.close(1013, "Resume from last received ball");
    } catch {}
  }
  private send(ws: Socket, body: string) {
    try {
      if (ws.bufferedAmount > 256 * 1024) {
        this.drop(ws);
        return false;
      }
      ws.send(body);
      return true;
    } catch {
      this.drop(ws);
      return false;
    }
  }
  private deliver(ws: Socket, p: Peer, f: Frame) {
    if (f.seq <= p.sent) return true;
    if (f.seq !== p.sent + 1) {
      this.drop(ws);
      return false;
    }
    if (!this.send(ws, f.body)) return false;
    try {
      ws.serializeAttachment(f.seq);
    } catch {
      this.drop(ws);
      return false;
    }
    p.sent = f.seq;
    return true;
  }
  async join(ws: Socket, since: number) {
    const p: Peer = { sent: since, pending: [] };
    this.peers.set(ws, p);
    try {
      ws.serializeAttachment(since);
      const through = this.high();
      if (since > through) {
        this.remove(ws);
        ws.close(1008, "Refresh snapshot");
        return;
      }
      if (since < through) {
        for await (const f of this.read(since, through)) {
          if (!this.peers.has(ws) || !this.deliver(ws, p, f)) return;
        }
      }
      // No await between checking the historical cursor and switching to live.
      if (!this.peers.has(ws)) return;
      if (p.sent !== through) {
        this.drop(ws);
        return;
      }
      for (const f of p.pending!) if (!this.deliver(ws, p, f)) return;
      p.pending = null;
      this.send(
        ws,
        JSON.stringify({
          type: "ready",
          through: p.sent,
          fixture: this.fixture,
        }),
      );
    } catch {
      this.drop(ws);
    }
  }
  publish(frame: Frame) {
    for (const [ws, p] of this.peers) {
      if (p.pending) {
        if (p.pending.length >= 64) this.drop(ws);
        else p.pending.push(frame);
      } else this.deliver(ws, p, frame);
    }
  }
  broadcast(event: unknown) {
    const body = JSON.stringify(event);
    // Replaying clients refresh the latest totals after ready.
    for (const [ws, p] of this.peers) if (!p.pending) this.send(ws, body);
  }
  ping(ws: Socket) {
    const peer = this.peers.get(ws);
    if (peer)
      this.send(ws, JSON.stringify({ type: "pong", through: peer.sent }));
  }
}
