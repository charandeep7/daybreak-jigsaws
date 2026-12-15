const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const url = process.argv[2] || "http://localhost:8787",
    errors = [];
  async function page(width, link = url) {
    const p = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 500,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => {
      console.error(e.stack);
      errors.push(e.message);
    });
    await p.route("**/app.js", async (r) => {
      const response = await r.fetch();
      await r.fulfill({
        response,
        body:
          (await response.text()) +
          `
 window.boardTest={
 at(i,target){let p=parts[i],v=new T.Vector3(target?p.tx:p.x,.09,target?p.tz:p.z).project(camera);return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2]},
 idle:()=>!frame&&parts.length===count,
 state:()=>parts.map(p=>[p.team.id,p.fixed,p.angle,p.x,p.z]),
 lock:()=>online?.lock,
 ready:()=>online?.ready&&!online.pending,
 };
 `,
      });
    });
    await p.goto(link, { waitUntil: "commit" });
    return p;
  }
  const idle = (p) => p.waitForFunction(() => window.boardTest?.idle());
  const at = (p, i, t = false) =>
    p.evaluate(([i, t]) => boardTest.at(i, t), [i, t]);
  const state = (p) => p.evaluate(() => boardTest.state());
  const score = (p, n) =>
    p.waitForFunction(
      (n) => document.querySelector("#score").textContent === n + " / 6",
      n,
    );
  try {
    const a = await page(1360);
    await idle(a);
    await a.click("#size");
    await a.click("#pop button:first-child");
    await a.click("#start");
    await a.click("#hint");
    await score(a, 1);
    await a.click("#back");
    await a.click("#coop");
    await a.click("#create");
    await a.waitForSelector("#link");
    const link = await a.inputValue("#link");
    console.log("Created room");
    const b = await page(390, link);
    for (const p of [a, b]) {
      await p.waitForSelector("#session.connected");
      await idle(p);
      await score(p, 0);
    }
    assert.deepEqual(await state(a), await state(b));
    console.log("Joined across viewports");
    const c = await page(900, link);
    await c.getByText("This room already has two players").waitFor();
    await c.close();
    const from = await at(a, 0),
      to = await at(a, 0, true);
    await a.mouse.move(...from);
    await a.mouse.down();
    await b.waitForFunction(() => boardTest.lock() === 0);
    await b.touchscreen.tap(...(await at(b, 0)));
    await b.getByText("Your partner is moving that piece").waitFor();
    await a.mouse.move(...to, { steps: 5 });
    await b.waitForSelector("#partner");
    await b.click("#hint");
    await score(a, 1);
    await a.mouse.up();
    await score(b, 2);
    await score(a, 2);
    console.log("Lock, drag and simultaneous hint passed");
    await b.reload({ waitUntil: "commit" });
    await b.waitForSelector("#session.connected");
    await score(b, 2);
    await idle(b);
    assert.deepEqual(await state(a), await state(b));
    const i = (await state(b)).findIndex((q) => !q[1]);
    await b.touchscreen.tap(...(await at(b, i)));
    await b.touchscreen.tap(...(await at(b, i, true)));
    await score(a, 3);
    for (let n = 4; n <= 6; n++) {
      await a.click("#hint");
      await score(b, n);
      await score(a, n);
    }
    for (const p of [a, b]) await p.waitForSelector("#again");
    await a.click("#again");
    await a.selectOption("#nextLevel", "1");
    await a.getByRole("button", { name: "Highland Mist", exact: true }).click();
    await a.click("#playNext");
    for (const p of [a, b]) {
      await p.waitForSelector('h1:text("Highland Mist")');
      await idle(p);
      await score(p, 0);
      assert.equal(p.url(), link);
    }
    const finish = async () => {
      for (let n = 1; n <= 6; n++) {
        await a.click("#hint");
        await score(a, n);
        await score(b, n);
      }
      await b.waitForSelector("#again");
    };
    await finish();
    await b.click("#again");
    await b.setInputFiles("#file", "public/5.jpg");
    await b.fill("#puzzleName", "Local sample");
    await b.click("#create");
    await b.click("#playNext");
    for (const p of [a, b]) {
      await p.waitForSelector('h1:text("Shared photo")');
      await idle(p);
      await score(p, 0);
      assert.equal(p.url(), link);
    }
    await a.reload({ waitUntil: "commit" });
    await a.waitForSelector("#session.connected");
    await idle(a);
    assert.equal(await a.innerText("h1"), "Shared photo");
    await finish();
    await b.click("#again");
    await b.selectOption("#nextSize", "12");
    await b.getByRole("button", { name: "Soft Paws", exact: true }).click();
    await b.click("#playNext");
    for (const p of [a, b]) {
      await p.waitForSelector('h1:text("Soft Paws")');
      await idle(p);
      await p.waitForFunction(
        () => document.querySelector("#score").textContent === "0 / 12",
      );
      assert.equal(p.url(), link);
    }
    console.log("Four boards with one invite, photo upload and rejoin passed");
    await b.close();
    await a.click("#back");
    await idle(a);
    await a.click("#start");
    await score(a, 1);
    await a.click("#back");
    await a.click("#difficulty");
    await a.click("#levels button:last-child");
    await a.click("#coop");
    await a.click("#create");
    await a.waitForSelector("#link");
    const guest = await page(390);
    await idle(guest);
    await guest.click("#coop");
    await guest.fill(
      "#code",
      (await a.innerText(".lobby strong")).toLowerCase(),
    );
    await guest.click("#join button");
    await guest.waitForSelector("#session.connected");
    await idle(guest);
    await guest.waitForFunction(() => location.hash.includes("."));
    assert.equal(guest.url(), a.url());
    const angle = (await state(a))[0][2];
    await guest.touchscreen.tap(...(await at(guest, 0)));
    await a.waitForFunction(
      (angle) => boardTest.state()[0][2] !== angle,
      angle,
    );
    await guest.waitForFunction(() => boardTest.ready());
    assert.deepEqual(await state(a), await state(guest));
    console.log("Room code and Expert rotation passed");
    assert.deepEqual(errors, []);
    console.log("Rejoin, touch placement, completion and solo save passed");
  } finally {
    await browser.close();
  }
})();
