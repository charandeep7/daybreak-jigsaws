// Only the confirmed crop is persisted. The source file never leaves the tab.
let db;
async function store(mode, action) {
  db ??= await new Promise((resolve, reject) => {
    const req = indexedDB.open("daybreak-photos", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("puzzles", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction("puzzles", mode);
    const req = action(tx.objectStore("puzzles"));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
export const readPhotos = () => store("readonly", (s) => s.getAll());
export const removePhoto = (id) => store("readwrite", (s) => s.delete(id));

export async function framePhoto(file, { modal, icons, created, active }) {
  const img = await createImageBitmap(file);
  if (!active()) {
    img.close();
    return;
  }
  modal(`<form id="framePhoto">
 <h2>Frame your photo</h2>
 <div class="crop"><canvas id="crop" width="1080" height="720"></canvas><span>Drag to reposition</span></div>
 <div class="framing"><i data-i="zoom-in"></i><input aria-label="Photo zoom" type="range" min="100" max="400" value="100" id="magnify"><output>100%</output>
 <button type="button" id="rotate"><i data-i="rotate-cw"></i>Rotate</button></div>
 <label for="puzzleName">Puzzle name</label>
 <input type="text" id="puzzleName" required placeholder="Give your puzzle a name" maxlength="48" autocomplete="off">
 <div class="framing"><small><i data-i="lock-keyhole"></i>Saved in this browser</small>
 <button class="primary" id="create" disabled>Create puzzle</button></div>
 <div id="photoError" role="alert"></div></form>`);
  icons();
  const form = document.querySelector("#framePhoto"),
    find = (s) => form.querySelector(s),
    canvas = find("canvas"),
    zoom = find("#magnify"),
    name = find("#puzzleName"),
    submit = find("#create");
  const dialog = form.closest("dialog");
  let turns = 0,
    x = 0,
    y = 0,
    down,
    busy = false;
  const limit = (v, r) => Math.max(-r, Math.min(r, v));
  function paint(c = canvas) {
    const ctx = c.getContext("2d"),
      a = turns % 2 ? img.height : img.width,
      b = turns % 2 ? img.width : img.height;
    const s = (Math.max(1 / a, 2 / 3 / b) * zoom.value) / 100;
    x = limit(x, Math.max(0, (a * s - 1) / 2));
    y = limit(y, Math.max(0, (b * s - 2 / 3) / 2));
    ctx.save();
    ctx.imageSmoothingQuality = "high";
    ctx.translate(c.width * (0.5 + x), c.height / 2 + c.width * y);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.scale(s * c.width, s * c.width);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
    find("output").value = zoom.value + "%";
  }
  function changeZoom(v) {
    const old = +find("output").value.replace("%", "");
    zoom.value = v;
    x *= zoom.value / old;
    y *= zoom.value / old;
    paint();
  }
  zoom.oninput = () => changeZoom(zoom.value);
  canvas.onwheel = (e) => {
    e.preventDefault();
    changeZoom(+zoom.value - e.deltaY * 0.16);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    down = [e.clientX, e.clientY, x, y];
  };
  canvas.onpointermove = (e) => {
    if (!down) return;
    x = down[2] + (e.clientX - down[0]) / canvas.clientWidth;
    y = down[3] + (e.clientY - down[1]) / canvas.clientWidth;
    paint();
  };
  canvas.onlostpointercapture = () => (down = null);
  find("#rotate").onclick = () => {
    turns = (turns + 1) % 4;
    x = y = 0;
    paint();
  };
  paint();
  name.oninput = () => (submit.disabled = busy || !name.value.trim());
  dialog.addEventListener("close", () => img.close(), { once: true });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const title = name.value.trim();
    if (!title || busy) return;
    busy = true;
    submit.disabled = true;
    const final = document.createElement("canvas");
    final.width = 2160;
    final.height = 1440;
    paint(final);
    try {
      const blob = await new Promise((resolve) =>
        final.toBlob(resolve, "image/jpeg", 0.94),
      );
      if (!blob) throw Error();
      const entry = {
        id: crypto.randomUUID(),
        title,
        blob,
        created: Date.now(),
      };
      await store("readwrite", (s) => s.put(entry));
      if (active()) dialog.close();
      created(entry);
    } catch {
      find("#photoError").textContent =
        "Could not save this puzzle. Check available browser storage and try again.";
      busy = false;
      name.oninput();
    }
  };
}
