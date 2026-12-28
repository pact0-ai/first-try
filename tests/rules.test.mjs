import { test } from "node:test";
import assert from "node:assert/strict";
import * as rules from "../skills/first-try/rules.mjs";
const { landingRefusal, addressRefusal } = rules;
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
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "not a link", "http://169.254.169.254/latest", "http://10.0.0.4/", "http://192.168.1.1/", "http://172.20.0.2/", "http://[fd00::1]/", "http://[::1]/", "http://[::ffff:192.168.1.1]/", "http://[::ffff:127.0.0.1]/", "http://[fe90::1]/", "http://100.100.1.1/", "http://0.0.0.0/"])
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

test("a form that only asks you to choose may go on, in a build on this computer", () => {
  const next = { ...button, type: "submit", name: "Next", inForm: true, choiceForm: true, at: "http://localhost:3000/cakes", sendsTo: "http://localhost:3000/size" };
  assert.equal(tapRefusal(next, "http://localhost:3000/cakes"), undefined);
  assert.ok(tapRefusal(next, "https://example.com/cakes"), "not on a public site");
  assert.ok(tapRefusal(next), "not when nobody says where it is");
  assert.ok(tapRefusal({ ...next, at: "https://example.com/form" }, "http://localhost:3000/cakes"), "not if the form is someone else's, shown inside the page");
  assert.ok(tapRefusal({ ...next, sendsTo: "https://example.com/size" }, "http://localhost:3000/cakes"), "not if it sends the choice elsewhere");
  assert.ok(tapRefusal({ ...next, choiceForm: false }, "http://localhost:3000/cakes"), "not if it asks for more than a choice");
  assert.ok(tapRefusal({ ...next, name: "Place order" }, "http://localhost:3000/cakes"), "not if it buys something");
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

test("a public name that points into a private network is refused", () => {
  assert.equal(addressRefusal("example.com", ["93.184.215.14", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"]), undefined);
  assert.equal(addressRefusal("localhost", ["127.0.0.1", "::1"]), undefined);
  for (const a of ["127.0.0.1", "10.1.2.3", "::1", "::ffff:10.0.0.1", "169.254.169.254"]) assert.ok(addressRefusal("example.com", ["93.184.215.14", a]), a);
});

test("a public link may not land on this computer or in a private network", () => {
  assert.equal(landingRefusal("https://example.com/", "https://www.example.com/en"), undefined);
  assert.equal(landingRefusal("http://localhost:3000/", "http://localhost:3000/login"), undefined);
  assert.ok(landingRefusal("https://example.com/", "http://localhost:3000/"));
  assert.ok(landingRefusal("https://example.com/", "http://127.0.0.1:3000/"));
  assert.ok(landingRefusal("https://example.com/", "http://192.168.1.1/"));
  for (const u of ["http://localhost./", "http://api.localhost:3000/", "http://LOCALHOST/"]) assert.ok(landingRefusal("https://example.com/", u), u);
  assert.equal(linkRefusal("http://shop.localhost:3000/"), undefined, "a local build under its own name");
});

test("another port on this computer is another site", () => {
  assert.ok(sameSite("http://localhost:3000/", "http://localhost:3000/a"));
  assert.ok(!sameSite("http://localhost:3000/", "http://localhost:5432/"));
});

test("a link that is really a button is judged as a button", () => {
  assert.ok(tapRefusal({ ...link, name: "Buy now", href: "https://x.com/shop#", goes: false }));
  assert.equal(tapRefusal({ ...link, name: "Join", href: "https://x.com/#join", goes: true }), undefined);
  assert.equal(tapRefusal({ ...link, name: "Next slide", href: "https://x.com/#", goes: false }), undefined);
});

test("buying and joining are refused in other languages too, and so are picture buttons", () => {
  for (const name of ["Köp nu", "Jetzt kaufen", "Anmelden", "Acheter", "Comprar ahora", "Skicka"]) assert.ok(tapRefusal({ ...button, name }), name);
  assert.ok(tapRefusal({ ...button, tag: "input", type: "image", inForm: true }));
  for (const name of ["Compress image", "Command menu", "Comprehensive view", "Envoy settings", "Sender list", "Payload", "Bookmarks"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
});

test("no key gets around what a tap may not do", () => {
  for (const key of ["Enter", "NumpadEnter", "\n", "\r"]) assert.ok(keyRefusal(key, { tag: "input", type: "text", inForm: true }), JSON.stringify(key));
  for (const key of ["Enter", "Space", " "]) {
    assert.ok(keyRefusal(key, { ...button, name: "Buy now" }), key);
    assert.equal(keyRefusal(key, { ...button, name: "Start game" }), undefined, key);
  }
  assert.equal(keyRefusal("Space", { tag: "body", type: "", name: "Buy a boat and send it to sea", inForm: false }), undefined, "a game that listens to the page");
  assert.equal(keyRefusal("k", { tag: "body", type: "", name: "", inForm: false }), undefined);
  for (const el of [{ tag: "div", role: "button" }, { tag: "li", role: "menuitem" }, { tag: "input", type: "checkbox" }]) assert.ok(keyRefusal("Enter", { type: "", inForm: false, ...el, name: "Pay now" }), el.role ?? el.type);
  assert.equal(keyRefusal("Space", { tag: "input", type: "text", name: "Send to", inForm: false }), undefined, "a space in a text field");
  const frame = { tag: "iframe", type: "", name: "", inForm: false };
  assert.ok(keyRefusal("Enter", frame), "Enter in a frame from elsewhere could send anything");
  assert.equal(keyRefusal("Space", frame), undefined, "embedded games need Space");
  for (const tag of ["frame", "object", "embed"]) assert.ok(keyRefusal("Enter", { ...frame, tag }), tag);
  assert.ok(tapRefusal({ tag: "button", type: "button", name: "Continue", words: "Continue Buy now", inForm: false }), "every label counts, not only the first");
  assert.ok(tapRefusal({ tag: "button", type: "button", name: "checkout", words: "", inForm: false }), "the name counts too");
  const sealed = { tag: "slow-pay", type: "", name: "", words: "", sealed: true, inForm: false };
  for (const key of ["Enter", "Space"]) assert.ok(keyRefusal(key, sealed), `${key} on a sealed part`);
  assert.equal(tapRefusal({ tag: "button", type: "button", name: "", words: "", inForm: false }), undefined, "games have buttons without words");
  assert.ok(keyRefusal("Enter", { ...sealed, name: "box" }), "a name in the code doesn't open a sealed part");
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "f1", words: "Card number" }), "a field is judged by every label too");
  for (const key of ["BrowserBack", "Control+Enter", "F12", ""]) assert.ok(keyRefusal(key, { tag: "body", inForm: false }), key);
});

// On Windows the report is opened through cmd, where & begins the next command, and a web address may hold one.
test("an address can't put a command into the folder's name", () => {
  const at = new Date("2026-12-28T19:05:07Z");
  assert.equal(rules.folderName("https://www.example.com/a?b=c", at), "www.example.com-2026-12-28-19-05-07");
  assert.equal(rules.folderName("http://x&calc&y.example.com/", at), "x_calc_y.example.com-2026-12-28-19-05-07");
  for (const odd of ["http://a,b;c=d.example.com/", "http://[2001:db8::1]/", "http://a'b(c)!.example.com/", "http://$a`b`.example.com/"]) assert.match(rules.folderName(odd, at), /^[\w.-]+$/, odd);
});
