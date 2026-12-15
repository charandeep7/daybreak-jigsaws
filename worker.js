import { DurableObject } from "cloudflare:workers";
import { grids, sizes, settle, table } from "./public/board.js";

const DAY = 86400000;
const MAX_BYTES = 1024 * 1024;
const failure = (status) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

function createGame(config) {
  return {
    version: 0,
    ...config,
    parts: deal(config),
    scores: [0, 0],
    start: null,
    end: null,
    expires: Date.now() + DAY,
  };
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    // The browser derives this opaque room ID from the invite key. The key never enters a request.
    const photo = /^\/photo\/([a-f0-9]{32}|[A-Z2-9]{10})$/.exec(url.pathname);
    if (photo) {
      if (
        request.headers.get("X-Daybreak") !== "photo" ||
        request.headers.get("Upgrade")
      )
        return failure(403);
      if (request.method === "PUT") {
        if (request.headers.get("Origin") !== url.origin) return failure(403);
        const size = Number(request.headers.get("Content-Length"));
        if (!Number.isInteger(size) || size < 32 || size > MAX_BYTES)
          return failure(413);
      } else if (request.method !== "GET") return failure(405);
      return env.ROOMS.getByName(photo[1]).fetch(request);
    }
    const match = /^\/coop\/([A-Z2-9]{10}|[a-f0-9]{32})$/.exec(url.pathname);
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
  // One shared counter bounds this game's R2 writes even across independent rooms.
  reserveUpload(source) {
    const day = Math.floor(Date.now() / DAY);
    const budget = this.store.get("budget");
    const current =
      budget?.day === day ? budget : { day, total: 0, sources: {} };
    if (current.total >= 1000 || current.sources[source] >= 30) return false;
    current.sources[source] = (current.sources[source] || 0) + 1;
    current.total++;
    this.store.put("budget", current);
    return true;
  }
  async photo(request, url) {
    const code = url.pathname.slice(7);
    const previous = this.game;
    const params = url.searchParams;
    const ticket = request.headers.get("X-Seat");
    const connected = () =>
      !!ticket &&
      this.sockets().some((ws) => ws.deserializeAttachment().ticket === ticket);
    const key = "rooms/" + code + (previous ? "/" + crypto.randomUUID() : "");
    if (request.method === "GET") {
      if (!this.game?.photo || this.game.expires <= Date.now())
        return failure(404);
      if (
        !connected() &&
        (params.has("version") ||
          this.game.version ||
          this.sockets().length >= 2)
      )
        return failure(409);
      if (
        params.has("version") &&
        Number(params.get("version")) !== (this.game.version ?? 0)
      )
        return failure(409);
      const reads = this.store.get("reads") || 0;
      if (reads >= 100) return failure(429);
      this.store.put("reads", reads + 1);
      const object = await this.env.PHOTOS.get(this.store.get("photoKey"));
      if (!object) return failure(404);
      return new Response(object.body, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (this.uploading) return failure(409);
    if (previous) {
      if (
        !previous.end ||
        !connected() ||
        previous.expires <= Date.now() ||
        params.get("version") !== String(previous.version ?? 0)
      )
        return failure(409);
    } else if (code.length !== 32 || params.has("version")) return failure(404);
    const count = Number(params.get("count")),
      level = Number(params.get("level")),
      tall = params.get("tall") === "true";
    if (!sizes.includes(count) || ![0, 1, 2].includes(level))
      return failure(400);
    this.uploading = true;
    try {
      const data = await request.arrayBuffer();
      if (data.byteLength < 32 || data.byteLength > MAX_BYTES)
        return failure(413);
      const source = request.headers.get("CF-Connecting-IP") || "local";
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(Math.floor(Date.now() / DAY) + ":" + source),
      );
      const tag = Array.from(new Uint8Array(digest, 0, 8), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      if (!(await this.env.ROOMS.getByName("photo-budget").reserveUpload(tag)))
        return failure(429);
      const game = createGame({ count, level, tall, photo: true });
      await this.env.PHOTOS.put(key, data);
      if (previous) {
        if (
          this.game !== previous ||
          !connected() ||
          previous.expires <= Date.now()
        ) {
          await this.env.PHOTOS.delete(key);
          return failure(409);
        }
        this.advance(game, key);
      } else {
        this.store.put("photoKey", key);
        this.store.put("game", game);
        this.game = game;
        await this.ctx.storage.setAlarm(game.expires);
      }
      return new Response(null, { status: 201 });
    } finally {
      this.uploading = false;
    }
  }
  welcome(ws, type = "welcome") {
    const { seat, ticket } = ws.deserializeAttachment();
    const peers = this.sockets();
    this.send(ws, {
      type,
      seat,
      ticket,
      game: this.game,
      now: Date.now(),
      players: peers.length,
      lock: this.lock(peers.find((s) => s !== ws)),
    });
  }
  advance(next, key) {
    const oldKey = this.store.get("photoKey");
    const peers = this.sockets();
    next.version = (this.game.version ?? 0) + 1;
    next.expires = this.game.expires;
    next.keyId = this.game.keyId;
    if (peers.length === 2) next.start = Date.now();
    if (key) this.store.put("photoKey", key);
    else this.store.delete("photoKey");
    this.store.delete("reads");
    this.store.put("game", next);
    this.game = next;
    for (const ws of peers) {
      const { seat, ticket } = ws.deserializeAttachment();
      ws.serializeAttachment({ seat, ticket });
      this.welcome(ws, "round");
    }
    if (oldKey) this.ctx.waitUntil(this.env.PHOTOS.delete(oldKey));
  }
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/photo/")) return this.photo(request, url);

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
        !/^\/coop\/[A-Z2-9]{10}$/.test(url.pathname) ||
        this.game ||
        !Number.isInteger(pic) ||
        pic < 0 ||
        pic >= 13 ||
        !sizes.includes(count) ||
        ![0, 1, 2].includes(level)
      )
        error = "Cannot create this puzzle";
      else {
        const keyId = params.get("keyId");
        const config = {
          pic,
          level,
          count,
          tall,
          keyId: /^[a-f0-9]{32}$/.test(keyId) ? keyId : null,
        };
        this.game = createGame(config);
        this.store.put("game", this.game);
        this.ctx.storage.setAlarm(this.game.expires);
      }
    }
    if (!this.game || this.game.expires <= Date.now())
      error = "Room not found or expired";
    if (peers.length >= 2) error = "This room already has two players";
    if (error) {
      ws.accept();
      ws.close(4000, error);
    } else {
      const seat = peers.length ? 1 - peers[0].deserializeAttachment().seat : 0;
      this.ctx.acceptWebSocket(ws);
      ws.serializeAttachment({ seat, ticket: crypto.randomUUID() });
      if (peers.length && !this.game.start) {
        this.game.start = Date.now();
        this.store.put("game", this.game);
      }
      this.welcome(ws);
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
    if (!game || game.expires <= Date.now() || !m) return;
    const { seat, ticket } = ws.deserializeAttachment();
    const other = this.sockets().find((s) => s !== ws);
    if (m.type === "keyRequest" || m.type === "keyReply") {
      if (other && !game.photo && typeof m.data === "string")
        this.send(other, { type: m.type, data: m.data });
      return;
    }
    if ((m.version ?? 0) !== (game.version ?? 0)) return;
    if (m.type === "next") {
      if (
        !game.end ||
        this.uploading ||
        !Number.isInteger(m.pic) ||
        m.pic < 0 ||
        m.pic >= 13 ||
        !sizes.includes(m.count) ||
        ![0, 1, 2].includes(m.level)
      ) {
        this.send(ws, { type: "busy" });
        return;
      }
      this.advance(
        createGame({
          pic: m.pic,
          count: m.count,
          level: m.level,
          tall: game.tall,
        }),
      );
      return;
    }
    if (game.end || !game.start) return;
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
      ws.serializeAttachment({ seat, ticket });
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
      ws.serializeAttachment({
        seat,
        ticket,
        team: p.team,
        until: Date.now() + 20000,
      });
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
    ws.serializeAttachment({ seat, ticket });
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
    const key = this.store.get("photoKey");
    if (key) await this.env.PHOTOS.delete(key);
    this.game = null;
    await this.ctx.storage.deleteAll();
  }
}
