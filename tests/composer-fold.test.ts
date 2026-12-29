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
  menu.remove();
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
