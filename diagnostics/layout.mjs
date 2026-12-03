import { createServer } from "vite";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "rnwave-layout-"));
const server = await createServer({ server: { host: "127.0.0.1", port: 5182, strictPort: true } });
await server.listen();
const log = fs.openSync(path.join(profile, "browser.log"), "w");
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
  "--remote-debugging-port=9224", `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", log, log], windowsHide: true });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const url = "http://127.0.0.1:5182/";
let ws;

try {
  let targets;
  for (let i = 0; i < 40; i += 1) {
    try {
      targets = await (await fetch("http://127.0.0.1:9224/json")).json();
      break;
    } catch { await pause(250); }
  }
  assert.ok(targets, "Chrome did not start");
  ws = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));

  let sequence = 0;
  const pending = new Map(), errors = [];
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    } else if (message.method === "Runtime.exceptionThrown" ||
               (message.method === "Runtime.consoleAPICalled" && message.params.type === "error")) {
      errors.push(message.params);
    }
  });
  const call = (method, params = {}) => new Promise((resolve) => {
    const id = ++sequence;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const reply = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (reply.result?.exceptionDetails) throw Error(JSON.stringify(reply.result.exceptionDetails));
    return reply.result?.result?.value;
  };
  const rect = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
  const mouse = (type, x, y, buttons) => call("Input.dispatchMouseEvent", {
    type, x, y, buttons, button: type === "mouseMoved" ? "none" : "left", clickCount: 1,
  });

  await call("Runtime.enable");
  await call("Page.navigate", { url: url + "diagnostics/targeted.html" });
  let audio;
  for (let i = 0; i < 960; i += 1) {
    await pause(250);
    const value = await evaluate("document.querySelector('#result')?.textContent");
    if (value?.startsWith("{")) {
      audio = JSON.parse(value);
      break;
    }
  }
  assert.equal(audio?.ok, true, audio?.error || "Audio diagnostics timed out");
  const report = { audio, layouts: [], errors };
  await call("Page.navigate", { url });
  await pause(800);

  for (const [width, height] of [[1680, 1024], [1280, 900], [768, 1024], [390, 844], [320, 780]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 620 });
    await pause(100);
    const layout = await evaluate(`({
      scrollWidth: document.documentElement.scrollWidth,
      panels: [...document.querySelectorAll('.voice-panel')].map(panel => ({
        panel: panel.getBoundingClientRect().toJSON(),
        waves: [...panel.querySelectorAll('.wave-button')].map(button => ({
          label: button.textContent, rect: button.getBoundingClientRect().toJSON(), selected: button.getAttribute('aria-pressed'),
          artwork: button.closest('.wave-tile').querySelector('.wave-tile__artwork').getBBox().width
        })),
        sliders: [...panel.querySelectorAll('input')].map(input => ({
          label: input.getAttribute('aria-label'), rect: input.getBoundingClientRect().toJSON()
        })),
        knobs: [...panel.querySelectorAll('[role=slider]')].map(button => button.getAttribute('aria-label'))
      }))
    })`);
    assert.equal(layout.scrollWidth, width, "Horizontal overflow");
    assert.equal(layout.panels.length, 2);
    for (const [index, { panel, waves, sliders, knobs }] of layout.panels.entries()) {
      assert.ok(Math.abs(panel.width / panel.height - 527 / 942) < .001, "Panel artwork stretches");
      assert.deepEqual(waves.map((wave) => wave.label), ["pulse", "sine", "sawtooth", "triangle"]);
      assert.deepEqual(waves.filter((wave) => wave.selected === "true").map((wave) => wave.label), [index === 0 ? "sine" : "triangle"]);
      assert.deepEqual(sliders.map((slider) => slider.label), ["Volume", "Decay", "Tempo", "Release"]);
      assert.deepEqual(knobs, ["Distort", "Sub", "Gain", "Tone", "Res"]);
      for (const { rect: hit } of [...waves, ...sliders]) {
        assert.ok(hit.left >= panel.left && hit.right <= panel.right && hit.top >= panel.top && hit.bottom <= panel.bottom);
        assert.ok(hit.height >= 23, "Control is too small");
      }
      assert.ok(waves.every((wave) => wave.artwork > 0), "Wave label artwork missing");
    }
    if (width === 1680) {
      assert.ok(Math.abs(layout.panels[0].panel.left - 40) < .1);
      assert.ok(Math.abs(layout.panels[1].panel.left - 1117) < .1);
      assert.deepEqual(await rect(".turntable"), {
        x: 595, y: 674, left: 595, top: 674, right: 1086, bottom: 984, width: 491, height: 310,
      });
    }
    report.layouts.push({ width, height, ...layout });
    const shot = await call("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(`diagnostics/layout-${width}.png`, Buffer.from(shot.result.data, "base64"));
  }

  await call("Emulation.setDeviceMetricsOverride", { width: 1680, height: 1024, deviceScaleFactor: 1, mobile: false });
  await pause(100);
  const slider = ".voice-panel--1 input[aria-label=Volume]";
  const track = await rect(slider);
  await mouse("mousePressed", track.left + track.width * .8, track.top + track.height / 2, 1);
  await mouse("mouseReleased", track.left + track.width * .8, track.top + track.height / 2, 0);
  assert.ok(await evaluate(`Number(document.querySelector('${slider}').value) > .8`), "Mouse did not move Volume");

  const knob = ".voice-panel--1 [aria-label=Gain]";
  const face = await rect(knob);
  await mouse("mousePressed", face.left + face.width / 2, face.top + face.height * .15, 1);
  await mouse("mouseMoved", face.left + face.width * .85, face.top + face.height / 2, 1);
  await mouse("mouseReleased", face.left + face.width * .85, face.top + face.height / 2, 0);
  assert.equal(await evaluate(`document.querySelector('${knob}').getAttribute('aria-valuenow')`), "8");

  const fader = await rect(".turntable__volume");
  await mouse("mousePressed", fader.left + fader.width / 2, fader.top + fader.height * .88, 1);
  await mouse("mouseReleased", fader.left + fader.width / 2, fader.top + fader.height * .88, 0);
  assert.ok(await evaluate("document.querySelector('.turntable__volume').value < .15"), "Master fader did not follow its vertical track");

  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await pause(150);
  const touchKnob = ".voice-panel--1 [aria-label=Sub]";
  const touchFace = await rect(touchKnob);
  await call("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [{ x: touchFace.left + touchFace.width / 2, y: touchFace.top + touchFace.height * .16 }],
  });
  await call("Input.dispatchTouchEvent", {
    type: "touchMove", touchPoints: [{ x: touchFace.left + touchFace.width * .85, y: touchFace.top + touchFace.height / 2 }],
  });
  await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert.equal(await evaluate(`document.querySelector('${touchKnob}').getAttribute('aria-valuenow')`), "4");

  for (const id of [1, 2]) {
    for (const wave of ["pulse", "sine", "sawtooth", "triangle"]) {
      const selector = `.voice-panel--${id} .wave-button--${wave}`;
      const selected = await evaluate(`(() => {
        const button = document.querySelector('${selector}');
        button.click();
        return new Promise(resolve => requestAnimationFrame(() => resolve(button.getAttribute('aria-pressed'))));
      })()`);
      assert.equal(selected, "true");
    }
  }
  report.pointerChecks = { horizontalRange: true, verticalRange: true, mouseKnob: true, touchKnob: true };
  assert.equal(errors.length, 0);
  fs.writeFileSync("diagnostics/targeted-report.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ audioChecks: audio.results.length + audio.controls.length, viewports: report.layouts.length, pointerChecks: report.pointerChecks, errors: errors.length }));
} finally {
  ws?.close();
  chrome.kill();
  fs.closeSync(log);
  await server.close();
}
