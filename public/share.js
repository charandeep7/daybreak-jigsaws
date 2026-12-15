// The raw invite secret stays in the URL fragment. Photo-first rooms use its
// digest as the room ID. Collection-first rooms keep their short code.
const hex = (bytes) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
const headers = { "X-Daybreak": "photo" };
const limit = 1024 * 1024;
export function photoSecret(value) {
  return value.trim().match(/#photo=([a-f0-9]{64})$/)?.[1];
}
export async function keys(secret) {
  const bytes = Uint8Array.from(secret.match(/../g), (pair) =>
    parseInt(pair, 16),
  );
  const key = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  const code = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes), 0, 16),
  );
  return { key, code };
}
async function compress(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1620;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.9, 0.78, 0.62, 0.45]) {
    const jpeg = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (jpeg && jpeg.size + 28 <= limit) return jpeg;
  }
  throw Error("Try a smaller photo.");
}
function check(response) {
  if (response.ok) return;
  if (response.status === 404)
    throw Error("This photo room expired or the link is incomplete.");
  if (response.status === 429)
    throw Error("Photo sharing limit reached. Try again later.");
  if (response.status === 409)
    throw Error("Room full or unavailable. Try again when a seat opens.");
  throw Error("Photo sharing is unavailable. Try again later.");
}
export const newSecret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function sharePhoto(url, options, signal, room) {
  const secret = room?.secret ?? newSecret();
  const { key, code: derived } = await keys(secret);
  const code = room?.code ?? derived;
  const blob = await compress(url);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    await blob.arrayBuffer(),
  );
  const response = await fetch(
    "/photo/" + code + "?" + new URLSearchParams(options),
    {
      method: "PUT",
      headers: room ? { ...headers, "X-Seat": room.ticket } : headers,
      signal,
      body: new Blob([iv, encrypted], { type: "application/octet-stream" }),
    },
  );
  check(response);
  return { blob, secret, code };
}
export async function openPhoto(room) {
  const { secret, code, ticket } = room;
  const { key } = await keys(secret);
  const response = await fetch(
    "/photo/" + code + "?version=" + (room.game.version ?? 0),
    {
      headers: { ...headers, "X-Seat": ticket },
      cache: "no-store",
    },
  );
  check(response);
  const data = new Uint8Array(await response.arrayBuffer());
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: data.subarray(0, 12) },
      key,
      data.subarray(12),
    );
    const blob = new Blob([clear], { type: "image/jpeg" });
    const image = await createImageBitmap(blob);
    const valid = image.width === 1620 && image.height === 1080;
    image.close();
    if (!valid) throw Error();
    return { blob, secret, code };
  } catch {
    throw Error("Could not verify the photo. Ask for the full invite link.");
  }
}

// A player joining a collection by short code has no fragment yet. Pass the
// invite key directly between seated browsers via an ephemeral ECDH exchange.
const suite = { name: "ECDH", namedCurve: "P-256" };
const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
async function wrappingKey(pair, peer) {
  const publicKey = await crypto.subtle.importKey(
    "raw",
    decode(peer),
    suite,
    false,
    [],
  );
  return crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    pair.privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function pairFor(room) {
  room.pair ??= await crypto.subtle.generateKey(suite, false, ["deriveKey"]);
  return encode(await crypto.subtle.exportKey("raw", room.pair.publicKey));
}
export async function exchange(room, msg) {
  if (!crypto.subtle || room.game.photo) return;
  if (msg?.type === "keyRequest" && room.secret) {
    const pub = await pairFor(room);
    const key = await wrappingKey(room.pair, msg.data);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(room.secret),
    );
    room.link.send({
      type: "keyReply",
      data: [pub, encode(iv), encode(body)].join("."),
    });
  } else if (msg?.type === "keyReply" && !room.secret && room.pair) {
    const [pub, iv, body] = msg.data.split(".");
    const key = await wrappingKey(room.pair, pub);
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv) },
      key,
      decode(body),
    );
    const value = new TextDecoder().decode(bytes);
    if (
      /^[a-f0-9]{64}$/.test(value) &&
      (!room.game.keyId || (await keys(value)).code === room.game.keyId)
    )
      room.secret = value;
  } else if (!msg && !room.secret && room.players === 2) {
    room.link.send({ type: "keyRequest", data: await pairFor(room) });
  }
}
