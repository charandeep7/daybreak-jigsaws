// The 256-bit secret stays in the URL fragment. Only its truncated digest
// identifies the room in HTTP requests, WebSocket URLs and R2 object names.
const hex = (bytes) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
const headers = { "X-Daybreak": "photo" };
const limit = 1024 * 1024;
export function photoSecret(value) {
  return value.trim().match(/#photo=([a-f0-9]{64})$/)?.[1];
}
async function keys(secret) {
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
export async function sharePhoto(url, options, signal) {
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const { key, code } = await keys(secret);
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
      headers,
      signal,
      body: new Blob([iv, encrypted], { type: "application/octet-stream" }),
    },
  );
  check(response);
  return { blob, secret, code };
}
export async function openPhoto(secret, signal) {
  const { key, code } = await keys(secret);
  const response = await fetch("/photo/" + code, {
    headers,
    signal,
    cache: "no-store",
  });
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
