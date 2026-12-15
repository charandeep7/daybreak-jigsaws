const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const base = process.argv[2] || "http://localhost:8787";
  const errors = [],
    traffic = [];
  let payload;
  async function page(width) {
    const p = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 500,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    p.on("request", (r) => {
      traffic.push(r.url().split("#")[0], JSON.stringify(r.headers()));
      if (r.method() === "PUT") payload = r.postDataBuffer();
    });
    p.on("response", (r) => {
      if (r.url().includes("/photo/")) console.log("Photo", r.status());
    });
    p.on("websocket", (ws) => traffic.push(ws.url()));
    await p.route("**/app.js", async (r) => {
      const response = await r.fetch();
      await r.fulfill({
        response,
        body:
          (await response.text()) +
          `
    window.sample={
      view:()=>[...Object.values(view),...Object.values(goal)],
      idle:()=>!frame&&parts.length===count,
      music:()=>Boolean(soundtrack?.bus),
      meter:()=>{const n=audio.ctx.createAnalyser();soundtrack.bus.connect(n);window.meter=n},
      volume:()=>{const d=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(d);return Math.max(...d.map(Math.abs))},
      pic:async()=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await (await fetch(photos[pic])).arrayBuffer()))),
      at:(target)=>{const p=parts[0],v=new T.Vector3(target?p.tx:p.x,.09,target?p.tz:p.z).project(camera);return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2]}
    }
   `,
      });
    });
    return p;
  }
  const idle = (p) => p.waitForFunction(() => window.sample?.idle());
  const view = (p) => p.evaluate(() => sample.view());
  const drag = async (p, from, to) => {
    await p.mouse.move(...from);
    await p.mouse.down();
    await p.mouse.move(...to, { steps: 6 });
    await p.mouse.up();
  };
  try {
    const a = await page(1360);
    await a.goto(base);
    await idle(a);
    await a.click("#sound");
    await a.click("#music");
    await a.evaluate(() => sample.meter());
    await a.waitForFunction(() => sample.volume() > 0.001);
    await a.click("#sound");
    assert(await a.evaluate(() => sample.music()));
    await a.click("#music");
    assert(!(await a.evaluate(() => sample.music())));
    await a.click("#music");
    await a.reload();
    await idle(a);
    assert.equal(await a.getAttribute("#music", "aria-pressed"), "true");
    await a.click("#music");
    console.log("Independent music output, mute and saved preference passed");
    await a.click("#size");
    await a.click("#pop button:first-child");
    await a.setInputFiles("#file", "public/5.jpg");
    await a.fill("#puzzleName", "Private test name");
    await a.click("#create");
    await a.waitForSelector('h1:text("Private test name")');
    await idle(a);
    await a.click("#coop");
    assert(!payload);
    await a.click("#create");
    await a.waitForSelector("#link");
    const link = await a.inputValue("#link"),
      secret = new URL(link).hash.slice(7);
    assert.equal(secret.length, 64);
    assert(payload?.length > 32 && payload.length <= 1048576);
    assert(!payload.includes(Buffer.from("Private test name")));
    assert(!payload.subarray(0, 2).equals(Buffer.from([255, 216])));
    const b = await page(390);
    await b.goto(base);
    await idle(b);
    await b.click("#coop");
    await b.fill("#code", link);
    await b.click("#join button");
    for (const p of [a, b]) {
      await p.waitForSelector("#session.connected");
      await idle(p);
    }
    assert.deepEqual(
      await a.evaluate(() => sample.pic()),
      await b.evaluate(() => sample.pic()),
    );
    assert(
      !traffic.some(
        (t) => t.includes(secret) || t.includes("Private test name"),
      ),
    );
    console.log("Encrypted photo, link privacy and identical puzzles passed");
    await a.click("#viewLock");
    await idle(a);
    const frozen = await view(a);
    await drag(a, [680, 415], [730, 330]);
    await a.mouse.wheel(0, 100);
    await drag(
      a,
      await a.evaluate(() => sample.at(false)),
      await a.evaluate(() => sample.at(true)),
    );
    await b.waitForFunction(
      () => document.querySelector("#score").innerText === "1 / 6",
    );
    assert.deepEqual(await view(a), frozen);
    await a.click("#viewLock");
    await drag(a, [680, 415], [750, 330]);
    assert.notDeepEqual(await view(a), frozen);
    await b.tap("#viewLock");
    assert(await b.isDisabled("#fit"));
    await b.tap("#viewLock");
    assert(!(await b.isDisabled("#fit")));
    console.log("Camera lock, piece placement and unlock passed");
    await a.close();
    await b.waitForSelector("#session:not(.connected)");
    await b.reload();
    await b.waitForSelector("#returnTable");
    await b.click("#returnTable");
    await b.waitForFunction(
      () => document.querySelector("#score").innerText === "1 / 6",
    );
    await b.click("#hint");
    await b.waitForFunction(
      () => document.querySelector("#score").innerText === "2 / 6",
    );
    for (let n = 3; n <= 6; n++) {
      await b.click("#hint");
      await b.waitForFunction(
        (n) => document.querySelector("#score").innerText === n + " / 6",
        n,
      );
    }
    await b.click("#look");
    await b.click("#nextRound");
    await b.getByRole("button", { name: "Kyoto at Dusk", exact: true }).click();
    await b.click("#playNext");
    await b.waitForSelector("#returnTable");
    await b.click("#returnTable");
    const c = await page(1200);
    await c.goto(link, { waitUntil: "commit" });
    for (const player of [b, c]) {
      await player.waitForSelector("#session.connected");
      await idle(player);
      assert.equal(await player.innerText("h1"), "Kyoto at Dusk");
      assert.equal(player.url(), link);
    }
    console.log("Original photo invite reopens the next collection board");
    await c.close();
    await b.click("#back");
    await idle(b);
    await b.click("#gallery");
    assert.equal(await b.locator(".deletePhoto").count(), 0);
    assert(!traffic.some((t) => t.includes(secret)));
    assert.deepEqual(errors, []);
    console.log("Host-independent rejoin and guest gallery privacy passed");
  } finally {
    await browser.close();
  }
})();
