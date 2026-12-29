import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mountComposerFold } from "../src/frontend/composer-fold.ts";

test("fold only an empty idle composer and never interrupt voice or a menu", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dom = new JSDOM(`<div data-promptbox>
    <div tabindex="0" class="tiptap" contenteditable="true"><p class="is-editor-empty"></p></div>
    <button aria-label="Collapse prompt box"></button></div><button id="outside"></button>`);
  const doc = dom.window.document;
  const box = doc.querySelector("[data-promptbox]")!;
  const editor = doc.querySelector<HTMLElement>(".tiptap")!;
  const collapse = doc.querySelector("button")!;
  let clicks = 0;
  collapse.getBoundingClientRect = () => ({width: 28, height: 28} as DOMRect);
  collapse.onclick = () => { clicks++; };
  let busy = false;
  let changed: () => void;
  editor.focus();
  const dispose = mountComposerFold(doc, {
    subscribe(fn) { changed = fn; return () => { changed = () => {}; }; },
    getSnapshot: () => ({ state: busy ? "recording" : "idle" }),
  });
  const tick = (ms = 500) => t.mock.timers.tick(ms);
  assert.equal(doc.documentElement.hasAttribute("data-vi-fold"), true);
  const lookup = t.mock.method(doc, "querySelectorAll");
  const outside = doc.getElementById("outside")!;
  outside.dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true }));
  assert.equal(lookup.mock.callCount(), 0, "clicking in the chat should not scan the document");
  editor.click();
  tick(59000);
  assert.equal(clicks, 0);
  editor.dispatchEvent(new dom.window.Event("keydown", { bubbles: true }));
  tick(2000);
  assert.equal(clicks, 0);
  tick(60000);
  assert.equal(clicks, 1);
  editor.blur();
  editor.focus();
  tick();
  assert.equal(clicks, 1);
  editor.blur();
  const menu = doc.createElement("div");
  menu.setAttribute("role", "menu");
  doc.body.append(menu);
  tick();
  assert.equal(clicks, 1);
  // BB keeps closed mobile drawers mounted with role="dialog" and inert.
  menu.setAttribute("role", "dialog");
  menu.setAttribute("inert", "");
  editor.focus();
  editor.blur();
  busy = true;
  changed!();
  tick(65000);
  assert.equal(clicks, 1);
  editor.textContent = "dictated draft";
  busy = false;
  changed!();
  tick();
  assert.equal(clicks, 1);
  editor.innerHTML = '<p class="is-editor-empty"></p>';
  editor.focus();
  editor.blur();
  tick();
  assert.equal(clicks, 2);
  box.setAttribute("data-promptbox-compact", "");
  editor.focus();
  editor.blur();
  tick();
  assert.equal(clicks, 2);
  box.removeAttribute("data-promptbox-compact");
  editor.focus();
  editor.blur();
  dispose();
  assert.equal(doc.documentElement.hasAttribute("data-vi-fold"), false);
  tick(65000);
  assert.equal(clicks, 2);
  dom.window.close();
});

test("autofocus stays compact, explicit editing opens even without a native collapse button", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dom = new JSDOM(`<div data-promptbox>
    <div data-promptbox-input-region><div id="root-compose-prompt" class="tiptap" contenteditable="true" tabindex="0">
      <p class="is-editor-empty"></p></div></div>
    <div data-promptbox-action-row><button>Mic</button></div></div>`);
  const doc = dom.window.document;
  const box = doc.querySelector("[data-promptbox]")!;
  const editor = doc.querySelector<HTMLElement>(".tiptap")!;
  const dispose = mountComposerFold(doc, {
    subscribe: () => () => {}, getSnapshot: () => ({ state: "idle" }),
  });
  const opened = () => box.hasAttribute("data-vi-open");
  editor.focus();
  assert.equal(opened(), false);
  assert.equal(box.hasAttribute("data-vi-interacted"), false, "mount and autofocus do not animate");
  doc.querySelector("button")!.click();
  assert.equal(box.hasAttribute("data-vi-interacted"), true, "mic actions can animate without expanding");
  assert.equal(opened(), false);
  editor.dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true }));
  assert.equal(opened(), true, "start expanding on press, before click");
  editor.click();
  editor.blur();
  t.mock.timers.tick(119);
  assert.equal(opened(), true);
  t.mock.timers.tick(1);
  assert.equal(opened(), false);
  editor.focus();
  editor.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "a", bubbles: true }));
  assert.equal(opened(), true);
  editor.textContent = "draft";
  editor.blur();
  t.mock.timers.tick(250);
  assert.equal(opened(), true);
  dispose();
  assert.equal(opened(), false);
  dom.window.close();
});

test("an empty thread collapses via BB's own arrow once, even when mounted after startup", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dom = new JSDOM("<body></body>");
  const doc = dom.window.document;
  const dispose = mountComposerFold(doc, {
    subscribe: () => () => {}, getSnapshot: () => ({ state: "idle" }),
  });
  const box = doc.createElement("div");
  box.setAttribute("data-promptbox", "");
  box.innerHTML = `<div data-promptbox-input-region>
    <div tabindex="0" class="tiptap" contenteditable="true"><p class="is-editor-empty"></p></div>
    <button aria-label="Collapse prompt box"></button></div>`;
  doc.body.append(box);
  const arrow = box.querySelector("button")!;
  const editor = box.querySelector<HTMLElement>(".tiptap")!;
  let clicks = 0;
  arrow.getBoundingClientRect = () => ({width: 28, height: 28} as DOMRect);
  arrow.onclick = () => { clicks++; box.setAttribute("data-promptbox-compact", ""); };
  box.dispatchEvent(new dom.window.Event("vi-composer-mounted", { bubbles: true }));
  t.mock.timers.tick(700);
  assert.equal(clicks, 0, "wait for BB autofocus before clicking the native arrow");
  editor.focus();
  box.dispatchEvent(new dom.window.Event("vi-composer-mounted", { bubbles: true }));
  t.mock.timers.tick(10);
  assert.equal(clicks, 1);
  assert.equal(box.hasAttribute("data-vi-interacted"), false, "BB autofocus and the automatic click are not user input");
  editor.dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true }));
  assert.equal(box.hasAttribute("data-vi-interacted"), true, "hand the next expansion to BB");
  box.removeAttribute("data-promptbox-compact");
  editor.click();
  box.dispatchEvent(new dom.window.Event("vi-composer-mounted", { bubbles: true }));
  t.mock.timers.tick(250);
  assert.equal(clicks, 1);
  assert.equal(box.hasAttribute("data-vi-open"), false);
  editor.blur();
  t.mock.timers.tick(250);
  assert.equal(clicks, 2);
  dispose();
  assert.equal(box.hasAttribute("data-vi-interacted"), false);
  dom.window.close();
});
