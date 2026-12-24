// What runs inside the page. The browser gets these as text, so each one stands alone.

/** Runs first in every page and frame of a visit. */
export const prepare = () => {
  // Sealed parts of a page are opened, so the visitor can read them and the check can see them.
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (how) { return attach.call(this, { ...how, mode: "open" }); };
  // Links that ask for a new tab open in this one, so the recording follows them.
  window.open = (url) => { if (url) location.href = url; return window; };
  addEventListener("click", (e) => { for (const n of e.composedPath()) if (n.tagName === "A" && n.target) n.removeAttribute("target"); }, true);
  // The browser itself says what is under the pointer.
  addEventListener("mousemove", (e) => { window.__firstTry = e.composedPath()[0]; }, true);
};

/** What a press on this element would do, and every word a person or a screen reader gets for it. */
export const describe = (el) => {
  const whole = (n) => ["BODY", "HTML"].includes(n.tagName);
  const up = (n) => n.parentElement || n.getRootNode().host;

  // All the words on it, through slots and parts inside parts.
  const said = (n) => {
    if (n.nodeType === 3) return n.data;
    if (n.nodeType !== 1 || ["SCRIPT", "STYLE"].includes(n.tagName)) return "";
    const inside = n.tagName === "SLOT" && n.assignedNodes().length ? n.assignedNodes() : (n.shadowRoot || n).childNodes;
    return [...["aria-label", "alt", "title", "placeholder"].map((a) => n.getAttribute(a)), ["INPUT", "BUTTON"].includes(n.tagName) && n.value, ...[...inside].map(said)].filter(Boolean).join(" ");
  };
  const plain = (n) => said(n).replace(/\s+/g, " ").trim();

  // The button, link or field it belongs to.
  let own = el, control = false;
  for (let n = el; n; n = up(n)) if (n.matches("a[href],button,input,select,textarea,summary,[role=button],[role=link]")) { own = n; control = true; break; }
  // None? Then the box around it that works as one, such as a whole card. A press reaches every box around it,
  // so the outermost counts, unless it holds so much text that it is the page itself.
  const hand = (n) => getComputedStyle(n).cursor === "pointer";
  const box = (n) => { const p = up(n); return p && !whole(p) ? p : null; };
  const works = (n) => !!n.onclick || n.tabIndex >= 0 || /^(menuitem|tab|option|switch|checkbox|radio|treeitem)/.test(n.getAttribute("role") || "") || (hand(n) && !(box(n) && hand(box(n))));
  if (!control && !whole(el)) for (let n = el; n; n = box(n)) if (works(n) && (!control || plain(n).length <= 300)) { own = n; control = true; }
  // A big box with a lot of text in it is the background, not a button.
  const back = whole(own) || (!control && plain(own).length > 80);

  const labels = [...(own.labels || []), ...(own.getAttribute("aria-labelledby") || "").split(" ").filter(Boolean).map((id) => own.getRootNode().getElementById?.(id)).filter(Boolean)];
  const words = [own, ...labels].flatMap((n) => [said(n), n.innerText]).join(" ").replace(/\s+/g, " ").trim();
  const code = own.getAttribute("name") || "";

  const page = own.ownerDocument;
  const form = own.form || own.closest("form");
  const fields = form ? [...form.elements].filter((f) => f.name !== undefined && !["hidden", "submit", "button", "reset"].includes(f.type) && f.tagName !== "BUTTON" && f.tagName !== "FIELDSET") : [];
  return {
    tag: own.tagName.toLowerCase(),
    type: (own.getAttribute("type") || (own.tagName === "BUTTON" && form ? "submit" : own.type) || "").toLowerCase(),
    name: back ? "" : (own.getAttribute("aria-label") || own.labels?.[0]?.innerText || own.innerText || plain(own) || own.value || own.placeholder || code).trim().slice(0, 120),
    words: back ? "" : [words, code, code.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ")].join(" "),
    sealed: [el, own].some((n) => n.tagName.includes("-") && !plain(n)),
    href: own.getAttribute("href") ? own.href : "",
    goes: !!own.getAttribute("href") && own.getAttribute("role") !== "button" && (own.href.split("#")[0] !== page.location.href.split("#")[0] || (own.hash.length > 1 && !!page.getElementById(own.hash.slice(1)))),
    autocomplete: own.getAttribute("autocomplete") || "",
    inForm: !!form,
    choiceForm: fields.length > 0 && fields.every((f) => /^(radio|checkbox|select-one|select-multiple)$/.test(f.type)) && /^get$/i.test(own.getAttribute("formmethod") || form.getAttribute("method") || "get"),
    at: page.URL,
    sendsTo: (form && URL.parse(own.getAttribute("formaction") || form.getAttribute("action") || page.URL, page.baseURI)?.href) || "",
    searchForm: !!form && (form.getAttribute("role") === "search" || (fields.length > 0 && fields.every((f) => f.type === "search" || /^(q|query|search|s)$/i.test(f.name)))),
  };
};

/** Is what the pointer found the thing itself, a part of it, or its label? */
export const partOf = (el) => {
  const found = window.__firstTry;
  for (let n = found; n; n = n.parentNode || n.host) if (n === el) return true;
  return !!found && found.closest("label")?.control === el;
};

/** The first piece of it on screen, measured from its own corner. A link over two lines has its middle between them. */
export const firstPiece = (el) => {
  const all = el.getBoundingClientRect();
  const r = [...el.getClientRects()].find((q) => q.width * q.height > 1);
  return r ? [r.x - all.x, r.y - all.y, r.width, r.height] : null;
};
