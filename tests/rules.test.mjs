import { test } from "node:test";
import assert from "node:assert/strict";
import { linkRefusal, tapRefusal, typeRefusal, keyRefusal, sameSite } from "../skills/first-try/rules.mjs";

const link = { tag: "a", type: "", name: "", href: "", inForm: false };
const button = { tag: "button", type: "button", name: "", href: "", inForm: false };

test("ordinary public pages and a local build may be opened", () => {
  for (const u of [
    "https://example.com",
    "https://example.com/menu?lang=sv&page=2",
    "https://my-game-git-main-team.vercel.app/",
    "https://github.com/someone/a-project-with-a-rather-long-name-indeed",
    "https://example.com/blog/how-we-rebuilt-the-checkout-in-a-weekend",
    "http://localhost:3000/pricing",
    "http://127.0.0.1:8080/",
  ]) assert.equal(linkRefusal(u), undefined, u);
});

test("links that carry access are refused, and the refusal never repeats them", () => {
  for (const u of [
    "https://user:hunter2@example.com/",
    "https://example.com/?token=abc",
    "https://example.com/file?X-Amz-Signature=abc",
    "https://example.com/#access_token=abc",
    "https://example.com/invite/9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c",
    "https://example.com/s/Zk3xQ9vT1mB7cR5nL2pW8yH4",
    "https://example.com/reset?code=771203",
  ]) {
    const why = linkRefusal(u);
    assert.ok(why, u);
    for (const part of ["hunter2", "abc", "9f8a7b", "Zk3x", "771203", "example.com"]) assert.ok(!why.includes(part), `${why} repeats ${part}`);
  }
});

test("only web pages, and never a private network", () => {
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "not a link", "http://169.254.169.254/latest", "http://10.0.0.4/", "http://192.168.1.1/", "http://172.20.0.2/", "http://[fd00::1]/"])
    assert.ok(linkRefusal(u), u);
});

test("looking around is allowed", () => {
  assert.equal(tapRefusal({ ...link, name: "Sign up", href: "https://x.com/signup" }), undefined);
  assert.equal(tapRefusal({ ...link, name: "Buy now", href: "https://x.com/shop" }), undefined);
  assert.equal(tapRefusal({ ...button, name: "Start game" }), undefined);
  assert.equal(tapRefusal({ ...button, name: "Menu" }), undefined);
  assert.equal(tapRefusal({ ...button, type: "submit", name: "Search", inForm: true, searchForm: true }), undefined);
});

test("anything that sends, buys, joins or deletes is refused", () => {
  for (const name of ["Sign up", "Create account", "Pay $5", "Place order", "Buy now", "Subscribe", "Send message", "Delete", "Donate", "Book now", "Confirm"])
    assert.ok(tapRefusal({ ...button, name }), name);
  assert.ok(tapRefusal({ ...button, type: "submit", name: "Go", inForm: true }), "a submit button in an ordinary form");
  assert.ok(tapRefusal({ ...link, name: "Email us", href: "mailto:a@b.c" }), "mail links");
  assert.ok(tapRefusal({ ...link, name: "Call", href: "tel:123" }), "phone links");
});

test("personal fields are never filled in", () => {
  for (const type of ["password", "email", "tel", "file"]) assert.ok(typeRefusal({ tag: "input", type, name: "x", autocomplete: "" }), type);
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "Card number", autocomplete: "cc-number" }));
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "Card number", autocomplete: "" }));
  assert.equal(typeRefusal({ tag: "input", type: "text", name: "Guess a word", autocomplete: "" }), undefined);
  assert.equal(typeRefusal({ tag: "input", type: "search", name: "Search", autocomplete: "" }), undefined);
});

test("Enter can't send a form, game keys work", () => {
  assert.ok(keyRefusal("Enter", { inForm: true }));
  assert.equal(keyRefusal("Enter", { inForm: true, searchForm: true }), undefined);
  assert.equal(keyRefusal("Enter", { inForm: false }), undefined);
  assert.equal(keyRefusal("ArrowLeft", { inForm: false }), undefined);
  assert.ok(keyRefusal("Meta+q", { inForm: false }), "shortcuts are out");
});

test("it stays on the site it was given", () => {
  assert.ok(sameSite("https://example.com/", "https://www.example.com/a"));
  assert.ok(sameSite("https://www.example.com/", "https://docs.example.com/"));
  assert.ok(!sameSite("https://example.com/", "https://example.org/"));
  assert.ok(!sameSite("https://a.vercel.app/", "https://b.vercel.app/"));
  assert.ok(!sameSite("https://example.com/", "https://badexample.com/"));
});
