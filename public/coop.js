// The invite stays in the URL fragment until the player enters the room.
export function roomCode(value) {
  const code = value
    .split("#join=")
    .pop()
    .trim()
    .replace(/\.[a-f0-9]{64}$/, "")
    .toUpperCase();
  return /^[A-Z2-9]{10}$/.test(code) ? code : null;
}
export function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(
    crypto.getRandomValues(new Uint8Array(10)),
    (n) => alphabet[n % 32],
  ).join("");
}
export function connect(code, config, onMessage, onDisconnect, onFailure) {
  let version = 0;
  let socket,
    retry,
    heartbeat,
    closed = false,
    attempts = 0,
    joined = false;
  function open() {
    const url = new URL("/coop/" + code, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    if (config && !joined)
      url.search = new URLSearchParams({ create: 1, ...config });
    const ws = (socket = new WebSocket(url));
    let last = Date.now();
    heartbeat = setInterval(() => {
      if (Date.now() - last > 35000) ws.close();
      else if (ws.readyState === 1) ws.send("ping");
    }, 15000);
    ws.onmessage = (e) => {
      if (closed) return;
      last = Date.now();
      if (e.data === "pong") return;
      const msg = JSON.parse(e.data);
      if (msg.type === "welcome") {
        joined = true;
        attempts = 0;
      }
      onMessage(msg);
    };
    ws.onclose = (e) => {
      clearInterval(heartbeat);
      if (closed) return;
      if (
        (e.code === 4000 &&
          !(joined && attempts < 3 && e.reason.includes("two players"))) ||
        (!joined && attempts >= 2)
      ) {
        onFailure(e.reason || "Could not connect. Please try again.");
        return;
      }
      onDisconnect();
      retry = setTimeout(open, Math.min(8000, 700 * 2 ** attempts++));
    };
  }
  open();
  return {
    setVersion(n) {
      version = n ?? 0;
    },
    send(data) {
      if (socket.readyState === 1)
        socket.send(JSON.stringify({ ...data, version }));
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(retry);
      socket.close();
    },
  };
}
