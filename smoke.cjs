const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    for (const width of [1360, 390]) {
      const p = await browser.newPage({
        viewport: { width, height: 844 },
        hasTouch: width < 500,
      });
      const errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e);
      });
      p.setDefaultTimeout(22000);
      // Project the live mesh centers into the test viewport. Only the test browser receives these helpers.
      await p.route("**/app.js", async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          body:
            (await response.text()) +
            `
 window.debugTable={
  center(i,home=false,offset=0){
    const p=parts[i],v=new T.Vector3(home?p.tx:p.x+offset,home?.09:.105,home?p.tz:p.z).project(camera)
    return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2}
  },
  groups:()=>parts.map(p=>p.team.id),
  idle:()=>!frame&&parts.length===count,
  angles:()=>parts.map(p=>p.angle),
  fixed:()=>parts.filter(p=>p.fixed).map(p=>p.i),
  state:()=>[level,board.visible,root.children.filter(o=>o.isLineLoop&&o.visible).length,view.pitch,view.yaw],
  size:()=>count
 }`,
        });
      });
      await p.goto(process.argv[2] || "http://localhost:8787");
      const idle = () => p.waitForFunction(() => window.debugTable?.idle());
      const at = (...args) =>
        p.evaluate((args) => debugTable.center(...args), args);
      const tap = async (pt) =>
        width < 500 ? p.touchscreen.tap(pt.x, pt.y) : p.mouse.click(pt.x, pt.y);
      const drag = async (a, b) => {
        await p.mouse.move(a.x, a.y);
        await p.mouse.down();
        await p.mouse.move(b.x, b.y, { steps: 4 });
        await p.mouse.up();
      };
      await idle();
      await p.click("#size");
      await p.click("#pop button:first-child");
      await p.click("#start");
      await idle();
      await p.click("#camera");
      await p.click("#pop button:first-child");
      await idle();
      if (width > 500) {
        // Align a neighboring pair on the table, offset from their destination.
        const from = await at(0, true),
          to = await at(1, true);
        const delta = (to.x - from.x) * 0.61;
        await drag(await at(0), { x: from.x + delta, y: from.y });
        await idle();
        await drag(await at(1), { x: to.x + delta, y: to.y });
        await idle();
        const groups = await p.evaluate(() => debugTable.groups());
        assert.equal(groups[0], groups[1]);
        await drag(await at(0), from);
      } else {
        for (const i of [0, 1]) {
          await tap(await at(i));
          await tap(await at(i, true));
          await idle();
        }
      }
      await idle();
      assert.equal(await p.innerText("#score"), "2 / 6");
      await p.reload();
      await idle();
      await p.click("#start");
      await idle();
      assert.equal(await p.innerText("#score"), "2 / 6");
      await p.click("#camera");
      await p.click("#pop button:nth-child(2)");
      await idle();
      for (let i = 2; i < 6; i++) {
        await p.click("#hint");
        await idle();
        assert.equal(await p.innerText("#score"), i + 1 + " / 6");
      }
      await p.click("#again");
      await idle();
      await p.setInputFiles("#file", "public/5.jpg");
      await p.waitForSelector("#puzzleName");
      assert(await p.isDisabled("#create"));
      await p.fill("#puzzleName", "  ");
      assert(await p.isDisabled("#create"));
      await p.fill("#puzzleName", "Pine & Lake");
      await p.click("#rotate");
      await p.locator("#magnify").press("ArrowRight");
      await p.click("#create");
      await p.waitForSelector('h1:text("Pine & Lake")');
      await idle();
      await p.reload();
      await idle();
      assert.equal(await p.innerText("h1"), "Pine & Lake");
      await p.click("#size");
      await p.click("#pop button:nth-child(6)");
      await p.click("#start");
      await idle();
      assert.equal(await p.innerText("#score"), "0 / 96");
      await p.click("#hint");
      await idle();
      assert.equal(await p.innerText("#score"), "1 / 96");
      await p.click("#setting");
      assert.equal(await p.locator("#views button").count(), 6);
      await p.click("#views button:nth-child(4)");
      await idle();
      assert.equal(await p.innerText("#score"), "1 / 96");
      await p.click("#back");
      await idle();
      await p.click("#difficulty");
      await p.click("#levels button:nth-of-type(2)");
      await idle();
      assert.deepEqual(await p.evaluate(() => debugTable.state().slice(0, 3)), [
        1,
        false,
        96,
      ]);
      await p.click("#difficulty");
      await p.click("#levels button:nth-of-type(3)");
      await idle();
      assert.deepEqual(await p.evaluate(() => debugTable.state().slice(0, 3)), [
        2,
        false,
        0,
      ]);
      await p.click("#start");
      await idle();
      assert.deepEqual(await p.evaluate(() => debugTable.state().slice(0, 3)), [
        2,
        false,
        0,
      ]);
      const a = await p.evaluate(() => debugTable.angles()[0]);
      await tap(await at(0));
      await idle();
      assert.notEqual(await p.evaluate(() => debugTable.angles()[0]), a);
      await drag({ x: width / 2, y: 420 }, { x: width / 2 + 90, y: 280 });
      await idle();
      const state = await p.evaluate(() => debugTable.state());
      assert(state[3] < 65 && state[4] < -10);
      for (let i = 0; i < 4; i++) await p.click("#hint");
      await idle();
      const ids = await p.evaluate(() => debugTable.fixed());
      assert.equal(ids.length, 4);
      console.log("Hint placements", ids);
      await p.click("#back");
      await idle();
      await p.click("#gallery");
      await p.click(".deletePhoto");
      await p.click("#remove");
      await p.waitForSelector("#shelf");
      await p.reload();
      await idle();
      await p.click("#gallery");
      assert.equal(await p.locator(".deletePhoto").count(), 0);
      assert.deepEqual(errors, []);
      console.log(width, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
