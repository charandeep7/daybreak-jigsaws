import { DurableObject } from "cloudflare:workers";
import { grids, sizes, settle, table } from "./public/board.js";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const match = /^\/coop\/([A-Z2-9]{10})$/.exec(url.pathname);
    if (!match || request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Not found", { status: 404 });
    if (request.headers.get("Origin") !== url.origin)
      return new Response("Forbidden", { status: 403 });
    return env.ROOMS.getByName(match[1]).fetch(request);
  },
};

function deal({ count, level, tall }) {
  const [cols, rows] = grids[sizes.indexOf(count)],
    w = 9 / cols,
    h = 6 / rows;
  const { slots } = table(count, w, h, tall, 1.6);
  return Array.from({ length: count }, (_, i) => {
    const [{ x, z }] = slots.splice(
      Math.floor(Math.random() * slots.length),
      1,
    );
    return {
      i,
      x,
      z,
      tx: ((i % cols) + 0.5) * w - 4.5,
      tz: (Math.floor(i / cols) + 0.5) * h - 3,
      team: i,
      angle: level === 2 ? (Math.floor(Math.random() * 4) * Math.PI) / 2 : 0,
      fixed: false,
    };
  });
}

export class PuzzleRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = ctx.storage.kv;
    this.game = this.store.get("game");
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }
  sockets() {
    return this.ctx.getWebSockets().filter((s) => s.readyState === 1);
  }
  send(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  }
  broadcast(msg, except) {
    for (const s of this.sockets()) if (s !== except) this.send(s, msg);
  }
  fetch(request) {
    const [client, ws] = Object.values(new WebSocketPair());
    const params = new URL(request.url).searchParams;
    const peers = this.sockets();
    let error;
    if (params.has("create")) {
      const pic = Number(params.get("pic")),
        level = Number(params.get("level")),
        count = Number(params.get("count")),
        tall = params.get("tall") === "true";
      if (
        this.game ||
        !Number.isInteger(pic) ||
        pic < 0 ||
        pic >= 13 ||
        !sizes.includes(count) ||
        ![0, 1, 2].includes(level)
      )
        error = "Cannot create this puzzle";
      else {
        const config = { pic, level, count, tall };
        this.game = {
          ...config,
          parts: deal(config),
          scores: [0, 0],
          start: null,
          end: null,
        };
        this.store.put("game", this.game);
        this.ctx.storage.setAlarm(Date.now() + 86400000);
      }
    }
    if (!this.game) error = "Room not found or expired";
    if (peers.length >= 2) error = "This room already has two players";
    if (error) {
      ws.accept();
      ws.close(4000, error);
    } else {
      const seat = peers.length ? 1 - peers[0].deserializeAttachment().seat : 0;
      this.ctx.acceptWebSocket(ws);
      ws.serializeAttachment({ seat });
      if (peers.length && !this.game.start) {
        this.game.start = Date.now();
        this.store.put("game", this.game);
      }
      this.send(ws, {
        type: "welcome",
        seat,
        game: this.game,
        now: Date.now(),
        players: peers.length + 1,
        lock: peers.length ? this.lock(peers[0]) : null,
      });
      this.broadcast(
        {
          type: "presence",
          players: 2,
          start: this.game.start,
          now: Date.now(),
        },
        ws,
      );
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  lock(ws) {
    const data = ws?.deserializeAttachment();
    return data?.until > Date.now() ? data.team : null;
  }
  webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 512) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const game = this.game;
    if (!game || game.end || !game.start || !m) return;
    const { seat } = ws.deserializeAttachment();
    const other = this.sockets().find((s) => s !== ws);
    const blocked = this.lock(other);
    const { type, i, x, z } = m;
    const validPoint =
      Number.isFinite(x) &&
      Number.isFinite(z) &&
      Math.abs(x) < 50 &&
      Math.abs(z) < 50;
    if (type === "cursor") {
      if (validPoint && other) this.send(other, { type, x, z });
      return;
    }
    const release = () => {
      ws.serializeAttachment({ seat });
      this.broadcast({ type: "unlock" }, ws);
    };
    const reject = () => {
      release();
      this.send(ws, { type: "state", game, now: Date.now(), rejected: true });
    };
    if (type === "cancel") {
      release();
      return;
    }
    if (!Number.isInteger(i) || i < 0 || i >= game.count) return;
    const { parts, count, level, tall } = game;
    const p = parts[i];
    if (p.fixed || blocked === p.team || m.team !== p.team) return reject();
    if (type === "grab" || type === "drag") {
      if (type === "drag" && (!validPoint || this.lock(ws) !== p.team))
        return reject();
      ws.serializeAttachment({ seat, team: p.team, until: Date.now() + 20000 });
      this.broadcast(
        { type, i, team: p.team, ...(type === "drag" ? { x, z } : {}) },
        ws,
      );
      return;
    }
    if (!["rotate", "drop", "hint"].includes(type) || this.lock(ws) !== p.team)
      return reject();
    const [cols, rows] = grids[sizes.indexOf(count)],
      w = 9 / cols,
      h = 6 / rows;
    const group = parts.filter((q) => q.team === p.team);
    if (type === "rotate") {
      if (level !== 2 || group.length !== 1) return reject();
      p.angle = (p.angle + 1.5 * Math.PI) % (Math.PI * 2);
    } else if (type === "drop") {
      if (!validPoint) return reject();
      const { spanX, spanZ } = table(count, w, h, tall, 1.6);
      const dx = x - p.x,
        dz = z - p.z;
      if (
        group.some(
          (q) => Math.abs(q.x + dx) > spanX || Math.abs(q.z + dz) > spanZ,
        )
      )
        return reject();
      for (const q of group) {
        q.x += dx;
        q.z += dz;
      }
    } else {
      for (const q of group) {
        q.x = q.tx;
        q.z = q.tz;
      }
    }
    const before = parts.filter((q) => q.fixed).length;
    const effect = settle(
      parts,
      p,
      level,
      cols,
      w,
      h,
      type === "hint",
      blocked,
    );
    const after = parts.filter((q) => q.fixed).length;
    game.scores[seat] += after - before;
    if (after === count) game.end = Date.now();
    this.store.put("game", game);
    ws.serializeAttachment({ seat });
    this.broadcast({
      type: "state",
      game,
      now: Date.now(),
      seat,
      effect,
      hint: type === "hint",
    });
  }
  webSocketClose(ws) {
    this.broadcast(
      {
        type: "presence",
        players: 1,
        start: this.game?.start,
        now: Date.now(),
      },
      ws,
    );
  }
  webSocketError(ws) {
    ws.close(1011, "Connection lost");
    this.webSocketClose(ws);
  }
  async alarm() {
    for (const s of this.sockets()) s.close(4000, "Room expired");
    this.game = null;
    await this.ctx.storage.deleteAll();
  }
}
