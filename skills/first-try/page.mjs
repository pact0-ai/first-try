// What runs inside the page. The browser gets these as text, so each one stands alone.

/** Runs first in every page and frame of a visit. */
export const prepare = () => {
  // Sealed parts of a page are opened, so the visitor can read them and the check can see them.
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (how) { return attach.call(this, { ...how, mode: "open" }); };
  // Where a page writes a document anew, as a place to try some code does in a frame, all that listened there is gone.
  const heard = [], on = (...how) => { heard.push(how); addEventListener(...how); };
  for (const name of ["open", "write", "writeln"]) {
    const own = Document.prototype[name];
    Document.prototype[name] = function (...words) { try { return own.apply(this, words); } finally { for (const how of heard) addEventListener(...how); } };
  }
  const say = console.debug.bind(console), frame = (name) => name && [...document.querySelectorAll("iframe,frame")].find((f) => f.name === name);
  // A form that would be posted stops here, before a script that makes the page work offline gets hold of it. Trackers post
  // theirs in frames nobody sees. The visitor has nothing to do with those, so nothing is said about them.
  // In a build on this computer the visitor may send one, the form around what is pressed, once. It has to go straight to the
  // server, not to such a script, and open in the page itself, not in a frame. Otherwise nobody could follow where it goes.
  const aim = (n, by) => by?.getAttribute("formtarget") || n.getAttribute("target") || document.querySelector("base[target]")?.target;
  const posts = (form, by) => {
    if ((by?.getAttribute("formmethod") || form.getAttribute("method") || "").toLowerCase() !== "post") return false;
    const to = frame(aim(form, by)), { width = 9, height = 9 } = to?.getBoundingClientRect() ?? {};
    if (form === window.__firstTryMay && window === top && !to && !navigator.serviceWorker?.controller) return !!(window.__firstTryMay = null);
    if (Math.min(innerWidth, innerHeight, width, height) > 8) say("first-try: send");
    return true;
  };
  on("submit", (e) => { if (!e.defaultPrevented && posts(e.target, e.submitter)) e.preventDefault(); });
  const submit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () { return posts(this) ? undefined : submit.call(this); };
  // Links and searches that ask for a new tab open in this one, so the recording follows them. A page can ask it for all its
  // links at once. A frame on the page that has the name is no new tab. A frame itself stays as it is, like a player whose
  // link opens a tab of its own: the visit takes care of that tab.
  if (window === top) {
    const send = (to, url) => { to.location.href = URL.parse(url, document.baseURI)?.href ?? url; };
    // An empty window is one the page writes in itself, to print a list for example, or sends on once it knows where. It lies
    // over the page, which stays as it was, until the page closes it or the visitor goes back.
    const empty = () => {
      document.querySelector("#first-try-window")?.remove();
      const look = new CSSStyleSheet(), tab = document.createElement("iframe");
      look.replaceSync("#first-try-window{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2147483647;visibility:visible}html:has(#first-try-window){overflow:hidden!important}body:has(>#first-try-window){visibility:hidden!important}");
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, look];
      tab.id = "first-try-window";
      document.body.append(tab);
      const inner = tab.contentWindow, shut = () => { tab.remove(); say("first-try: shut"); }, on = (url) => { shut(); say("first-try: tab"); send(window, url); };
      Object.assign(inner, { print: window.print, close: shut });
      say("first-try: window");
      const place = { assign: on, replace: on, get href() { return "about:blank"; }, set href(url) { on(url); }, toString: () => "about:blank" };
      return new Proxy({}, {
        get: (_, key) => (key === "location" ? place : typeof inner[key] === "function" ? inner[key].bind(inner) : inner[key]),
        set: (_, key, value) => { if (key === "location") on(value); else inner[key] = value; return true; },
      });
    };
    window.open = (url, name) => {
      const to = frame(name)?.contentWindow || (/^_(self|parent|top)$/i.test(name) && window);
      if (!to && (!url || String(url) === "about:blank")) return empty();
      if (!to) say("first-try: tab");
      if (url) send(to || window, url);
      return to || window;
    };
    const stay = (n, by) => {
      const target = aim(n, by);
      if (!target || /^_(self|parent|top)$/i.test(target) || frame(target)) return;
      by?.removeAttribute("formtarget");
      n.setAttribute("target", "_self");
      say("first-try: tab");
    };
    on("click", (e) => { for (const n of e.composedPath()) if (/^(a|area)$/i.test(n.tagName)) stay(n); }, true);
    on("submit", (e) => stay(e.target, e.submitter), true);
    const sends = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () { stay(this); return sends.call(this); };
  }
  // The print window shows nowhere in a hidden browser. Its question whether another app may open doesn't either, and
  // the tab would be dead until someone answers it. So neither opens, and the visit hears what a person would have got.
  window.print = () => say("first-try: print");
  // The same goes for the windows in which a person picks a file or a place for one. The page hears that they were closed.
  const closed = (what) => (how) => { say(`first-try: ${what} ${how?.suggestedName ?? ""}`); return Promise.reject(new DOMException("The user aborted a request.", "AbortError")); };
  for (const [name, what] of [["showOpenFilePicker", "file"], ["showDirectoryPicker", "file"], ["showSaveFilePicker", "save"]]) if (window[name]) window[name] = closed(what);
  const share = window.Navigator.prototype.share; // one that nobody pressed for doesn't open
  if (share) Navigator.prototype.share = function (how) { return navigator.userActivation.isActive ? closed("share")(how) : share.call(this, how); };
  // Before some things a browser asks the person. A hidden one says no at once, or never says a word. Without a secure address,
  // or in a frame that isn't allowed to, nobody is asked. Some questions stand in a window of their own that opens only after
  // a press. In a hidden browser it shows nowhere, and the tab would be dead until someone closes it. `no` is the answer then.
  const asks = (home, name, policy, what = () => policy, no) => {
    const own = home?.[name];
    if (own) home[name] = function (...how) {
      const rules = document.featurePolicy;
      const asked = isSecureContext && !(rules?.features().includes(policy) && !rules.allowsFeature(policy)) && (!no || navigator.userActivation.isActive);
      if (asked) say(`first-try: asks ${what(...how)}`);
      return asked && no ? Promise.reject(new DOMException("The person said no.", no)) : own.apply(this, how);
    };
  };
  asks(window.Geolocation?.prototype, "getCurrentPosition", "geolocation", () => "where");
  asks(window.Geolocation?.prototype, "watchPosition", "geolocation", () => "where");
  asks(window.MediaDevices?.prototype, "getUserMedia", "camera", (how) => (how?.video ? "camera" : "microphone"));
  asks(window.MediaDevices?.prototype, "getDisplayMedia", "display-capture", () => "screen", "NotAllowedError");
  asks(window.PaymentRequest?.prototype, "show", "payment", () => "card", "AbortError");
  for (const [home, name, policy] of [[window.Bluetooth, "requestDevice", "bluetooth"], [window.USB, "requestDevice", "usb"], [window.Serial, "requestPort", "serial"]]) asks(home?.prototype, name, policy, () => "device", "NotFoundError");
  asks(window.Notification, "requestPermission", "notifications", () => "notices");
  asks(window.Clipboard?.prototype, "readText", "clipboard-read", () => "clipboard");
  asks(window.Clipboard?.prototype, "read", "clipboard-read", () => "clipboard");
  window.navigation?.addEventListener("navigate", (e) => {
    const app = e.destination.url.split(":")[0].toLowerCase();
    if (/^(https?|about|blob|data|javascript|file)$/.test(app)) return;
    e.preventDefault();
    say(`first-try: app ${app}`);
  });
  // A person gets the mouse, or the rest of the screen, back from a game by pressing Escape, and the page never hears that key.
  // A hidden browser leaves both with the game.
  document.addEventListener("pointerlockchange", () => document.pointerLockElement && say("first-try: mouse"));
  document.addEventListener("fullscreenchange", () => document.fullscreenElement && say("first-try: large"));
  on("keydown", (e) => {
    if (e.key !== "Escape" || !(document.pointerLockElement || document.fullscreenElement)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    document.exitPointerLock();
    if (document.fullscreenElement) document.exitFullscreen();
  }, true);
  // The browser itself says what is under the pointer.
  on("mousemove", (e) => { window.__firstTry = e.composedPath()[0]; }, true);
  // Asked first of all when a finger presses: is that still what was judged?
  for (const type of ["mousedown", "mouseup", "click"]) on(type, (e) => window.__firstTryCheck?.(e), true);
};

/** What a press on this element would do, and every word a person or a screen reader gets for it. */
export const describe = (el) => {
  // Some editors are the body of a frame.
  const whole = (n) => ["BODY", "HTML"].includes(n.tagName) && !(n.isContentEditable && window !== top);
  const parent = (n) => n.parentElement || n.getRootNode().host;
  const up = (n) => n.assignedSlot || parent(n); // words given to a part of its own belong to the button around their slot
  const text = (n) => !/^(submit|image|button|reset|checkbox|radio)$/.test(n.type); // an input to write in

  // What is in it, through slots and parts inside parts. What stands in a field is no name of it: `holds` tells that.
  const inside = (n) => (n.tagName === "TEXTAREA" ? [] : [...(n.tagName === "SLOT" && n.assignedNodes().length ? n.assignedNodes() : (n.shadowRoot || n).childNodes)]);
  // An answer folded away under its question takes no room until someone opens it. A part placed freely can show all the same.
  const loose = (n) => inside(n).some((c) => c.nodeType === 1 && (/absolute|fixed/.test(getComputedStyle(c).position) || loose(c)));
  const folded = (n) => {
    const { display, overflowY } = getComputedStyle(n);
    return n.offsetHeight === 0 && overflowY === "hidden" && /^(block|flex|grid|flow-root)$/.test(display) && !loose(n);
  };
  // The words shown on it, each block on its own line and `gap` between the pieces of a line. `labels` adds what a screen
  // reader says, with a bar after each. A label nobody sees still names its field, and a button nobody sees is still pressed by Enter.
  const lines = (n, labels, gap = "", part = false) => {
    if (n.nodeType === 3) return n.data.replace(/\s+/g, " ");
    if (n.nodeType !== 1 || ["SCRIPT", "STYLE", "OPTION", "OPTGROUP"].includes(n.tagName)) return "";
    if (n.tagName === "BR") return "\n";
    const { display } = getComputedStyle(n);
    if (part && (display === "none" || folded(n))) return "";
    const extra = labels ? [...["aria-label", "alt", "title", "placeholder"].map((a) => n.getAttribute(a)), (n.tagName === "BUTTON" || (n.tagName === "INPUT" && !text(n))) && n.value].filter(Boolean) : [];
    const words = [...extra.map((label) => ` ${label} | `), ...inside(n).map((c) => lines(c, labels, gap, true))].join(gap);
    return /^(inline|contents|ruby)/.test(display) ? words : `\n${words}\n`;
  };
  const plain = (n) => lines(n, true, " ").replace(/[\s|]+/g, " ").trim();
  // Every way to read it. "Sign" over "up" is one thing to do, a big first letter belongs to its word, and an icon
  // written as a word, "shopping_cart", does not.
  const said = (n) => ["", " "].flatMap((gap) => { const all = lines(n, true, gap); return [all, all.replace(/\s+/g, " ")]; }).join(" | ");

  const hand = (n) => getComputedStyle(n).cursor === "pointer";
  const box = (n) => { const p = up(n); return p && !whole(p) ? p : null; };
  // React gives every box it draws into, around the whole app or a dialog, a handler that does nothing, and marks it.
  const drawn = (n) => Object.keys(n).some((key) => /^(__reactContainer\$|_reactListening)/.test(key));
  const works = (n) => (!!n.onclick && !drawn(n)) || n.tabIndex >= 0 || /^(menuitem(checkbox|radio)?|tab|option|switch|checkbox|radio|treeitem)$/.test(n.getAttribute("role") || "") || (hand(n) && !(box(n) && hand(box(n))));

  // The button, link or field it belongs to. A part of the page to write in is a field too, whatever is written there,
  // but not what works by itself in the middle of it.
  let own = el, control = false, edits = false;
  for (let n = el; n && !control; n = up(n)) {
    edits = !!(el.isContentEditable && n.isContentEditable) && !parent(n)?.isContentEditable;
    const acts = n.matches("a[href],button,input,select,textarea,summary,[role=button],[role=link]") || (n.tagName === "LABEL" && n.control) || (el.isContentEditable && !edits && works(n));
    if (acts) edits = false;
    if (acts || edits) [own, control] = [n.control || n, true];
  }
  // None? Then the box around it that works as one, such as a whole card. A press reaches every box around it,
  // so the outermost counts, unless it holds so much text that it is the page itself.
  if (!control && !whole(el)) for (let n = el; n; n = box(n)) if (works(n) && (!control || plain(n).length <= 300)) { own = n; control = true; }
  // A big box with a lot of text in it is the background, not a button.
  const back = whole(own) || (!control && plain(own).length > 80);

  const labelsOf = (n) => [...(n.labels || []), ...(n.getAttribute("aria-labelledby") || "").split(" ").filter(Boolean).map((id) => n.getRootNode().getElementById?.(id)).filter(Boolean)];
  const titleOf = (n) => ["aria-label", "title", "placeholder", "data-placeholder", "aria-placeholder"].map((a) => n.getAttribute(a)).filter(Boolean);
  const [labels, title] = [labelsOf(own), titleOf(own)];
  // What is written in a part of a text goes into the whole of it.
  let host = el;
  while (el.isContentEditable && parent(host)?.isContentEditable) host = parent(host);
  // The choices of a list are not what it is called.
  const list = own.tagName === "SELECT";
  const shows = (n) => (list ? plain(n) : [...n.querySelectorAll("*")].some(folded) ? lines(n, false).replace(/\s*\n\s*/g, "\n") : n.innerText);
  const words = [...(edits ? title : [own]), ...labels].flatMap((n) => (n.nodeType ? [said(n), shows(n)] : [n])).join(" | ").replace(/[^\S\n]+/g, " ").trim();
  const code = own.getAttribute("name") || "";

  const page = own.ownerDocument;
  // A button made of parts belongs to the form around the whole of it.
  let form = own.form;
  for (let n = own; n && !form; n = up(n)) form = n.closest("form");
  const fields = form ? [...form.elements].filter((f) => f.name !== undefined && !["hidden", "submit", "button", "reset"].includes(f.type) && f.tagName !== "BUTTON" && f.tagName !== "FIELDSET") : [];
  // Enter presses the first button that sends, also if that is a picture. A button may send in a way of its own.
  const go = form && [...form.getRootNode().querySelectorAll("button,input")].find((f) => f.form === form && /^(submit|image)$/.test(f.type));
  const label = go ? said(go) : "";
  const method = ((/^(submit|image)$/.test(own.type) ? own : go)?.getAttribute("formmethod") || form?.getAttribute("method") || "get").toLowerCase(), asks = method === "get"; // the browser only asks for a page
  const chooses = (f) => /^(radio|checkbox|select-one|select-multiple)$/.test(f.type);
  if (window.__firstTryMay === true) window.__firstTryMay = form; // the press that comes now may send this one, and no other
  // A button outside a form is judged with every field that can be seen: in its dialog, or else on the whole page.
  const all = (n) => inside(n).flatMap((c) => (c.nodeType === 1 ? [c, ...all(c)] : []));
  const among = () => {
    for (let n = up(own); n; n = up(n)) {
      const seen = up(n) && !n.matches("dialog,[role=dialog]") ? [] : all(n).filter((f) => /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName) && !/^(hidden|submit|image|button|reset)$/.test(f.type) && f.getClientRects().length);
      if (seen.length) return seen;
    }
    return [];
  };
  // A search says so itself, or in every field, or on its button if it wants nothing personal and no text.
  const finds = (...words) => words.some((w) => /^\W*(search|find|sök|hitta|suche|finde|cherche|recherche|trouve|busca|encuentra)/i.test(w || ""));
  const seeks = (f) => f.type === "search" || /^(q|query|search|s)$/i.test(f.name) || finds(f.placeholder, f.getAttribute("aria-label"), f.labels?.[0]?.innerText);
  // The words of that button speak for the fields and for itself, not for another button beside it, and only if someone can see it.
  const leads = go?.getClientRects().length > 0 && (own === go || fields.includes(own));
  // The button has a say too: with "Invite" beside it, "Search people" is not a search. One without words, or "Go", is.
  const press = /^(submit|image)$/.test(own.type) ? said(own) : label;
  const shown = !/\p{L}/u.test(press) || press.split(/[|\n]/).some((w) => finds(w) || /^\W*(go|ok(ay)?|let['’]?s go|show|view|see|filter|submit|enter|look ?up|browse|explore|results?|apply (the )?filters?|((start|run|new|begin|do) )(a |the |your )?search|check(?!\W*(in|out|me)(?!\p{L}))|get (the |a |my |your )?(weather|forecast|results?|info(rmation)?|details?|directions?|route|times?|timetable|prices?|data|stats|lyrics|definition)|track( (my |your |the )?(parcel|package|order|shipment|delivery|flight|train|bus))?\W*$|visa|kör|zeigen|anzeigen|los|afficher|voir|ver|mostrar|ir)(?!\p{L})/iu.test(w));
  const search = form && (form.closest("search,[role=search]") || (shown && fields.some(seeks) && fields.every((f) => seeks(f) || chooses(f)))
    || (leads && fields.length > 0 && finds(...label.split("|")) && fields.every((f) => !/^(email|password|tel|file|textarea)$/.test(f.type))));
  // Where a link leads. One that carries an action of its own is a button, whatever its address says. A list can act too.
  // Behind "#" comes a place on the page or, in a small app, the address of another page, such as "#/book".
  const to = own.getAttribute("href") ? URL.parse(own.getAttribute("href"), own.baseURI) : null;
  const acts = own.getAttributeNames().some((a) => /^(data-)?hx-(post|put|patch|delete)$|^data-(turbo-)?method$|click.*\.prevent|^(on|@|x-on:|wire:)change/.test(a)) || /return false|preventDefault/.test(own.getAttribute("onclick") || "");
  const choice = el.closest?.("option")?.label || "";
  // A bare yes, or a bare "Continue", is judged by what was asked: by all the words of its dialog besides those on buttons, or
  // else by the first ones around it that say something. Of a long text the beginning counts, every question, and what comes right before the button.
  const buttons = (n) => inside(n).flatMap((c) => (c.nodeType !== 1 ? [] : c.matches("a,button,input,[role=button]") ? [c] : buttons(c)));
  const spoken = (n, yes, gap, labelled) => {
    if (n === yes) return "\0";
    if (n.nodeType === 3) return n.data.replace(/\s+/g, " ");
    if (n.nodeType !== 1 || n.matches("a,button,input,select,script,style,[role=button]")) return "";
    const { display } = getComputedStyle(n), words = inside(n).map((c) => spoken(c, yes, gap, labelled)).join(gap);
    return display === "none" ? "" : n.tagName === "BR" ? "\n" : /^(inline|contents|ruby)/.test(display) ? words : `\n${(labelled.includes(n) && n.getAttribute("aria-label")) || ""}\n${words}\n`;
  };
  const question = (yes) => {
    const label = yes ? plain(yes) : "", agrees = /^\W*(yes|yep|yeah|sure|ok(ay)?|i['’]?m sure|do it|go ahead|ja|jo|oui|s[ií])(?!\p{L})/iu.test(label);
    if (!agrees && !/^\W*(continue|proceed|fortsätt|weiter|fortfahren|continuer|continuar)\W*$/iu.test(label)) return "";
    const around = [];
    for (let n = up(yes); n && n.tagName !== "HTML"; n = up(n)) around.push(n);
    const beside = around.findIndex((n) => buttons(n).some((b) => /^\W*(no|nope|not now|maybe later|skip|cancel|keep|never ?mind|don['’]?t|nej|avbryt|nein|abbrechen|non|annuler|cancelar)(?!\p{L})/iu.test(plain(b))));
    const boxed = (n) => n.matches("dialog,[role=dialog],[role=alertdialog]");
    const holds = beside < 0 ? around.find(boxed) : (around.find((n, i) => i >= beside && boxed(n)) || around.find((n, i) => i >= beside && /\?|\p{L}[^\p{L}]+\p{L}/u.test(spoken(n, yes, "", []))));
    return (holds ? ["", " "] : []).map((gap) => { // as for a name: an icon written as a word stands right before the first one
      const all = spoken(holds, yes, gap, around).replace(/\s*\n\s*/g, "\n"), before = all.split("\0")[0].slice(-200), questions = all.split(/\n|(?<=[.!?])\s/).filter((s) => /\?\W*$/.test(s));
      // "Continue", or a yes without a no beside it, stands under all kinds of text. There only a question counts, unless it asks if one is sure.
      if (!(agrees && beside >= 0) && !questions.some((q) => /(?<!\p{L})(sure|sicher|säker|s[uû]re?|segur[oa])(?!\p{L})/iu.test(q))) return questions.join("\n");
      return whole(holds) ? before : all.length > 600 ? [all.slice(0, 200), ...questions, before].join("\n") : all;
    }).join("\n");
  };
  return {
    tag: edits && !whole(own) ? "textarea" : own.tagName.toLowerCase(),
    type: ((own.tagName !== "BUTTON" && own.getAttribute("type")) || own.type || "").toLowerCase(),
    name: back ? "" : (own.getAttribute("aria-label") || (own.labels?.[0] && shows(own.labels[0])) || (edits ? [...labels.map(shows), ...title][0] || "" : shows(own) || plain(own) || own.value || own.placeholder || code)).trim().slice(0, 120),
    words: back ? "" : [words, ...(search && asks ? [] : [code, code.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ")])].join(" | "),
    holds: (own.tagName === "TEXTAREA" || (own.tagName === "INPUT" && text(own))) && own.value === own.defaultValue ? own.value : "", // what the page itself wrote in the field
    into: el.isContentEditable ? [...labelsOf(host).map(shows), ...titleOf(host)].join(" | ") : "",
    asked: control && !edits && (acts || !/^(radio|checkbox)$/.test(own.type)) ? question(own) : "",
    entersAsked: question(go),
    role: own.getAttribute("role") || "",
    presses: /^(BUTTON|A|AREA|SUMMARY)$/.test(own.tagName) || /^(submit|image|button|reset)$/.test(own.type) || /^(button|link|menuitem|option|tab)$/.test(own.getAttribute("role")),
    off: own.matches(":disabled") || own.getAttribute("aria-disabled") === "true",
    fixed: !!own.readOnly || own.getAttribute("aria-readonly") === "true",
    choice, // of a list that shows its choices openly, the one that was found
    open: list && (own.multiple || own.size > 1),
    sealed: [el, own].some((n) => n.tagName.includes("-") && !plain(n) && !n.textContent.trim()),
    href: to?.href || "",
    goes: /^(https?|blob):$/.test(to?.protocol) && !acts && (to.href.split("#")[0] !== page.location.href.split("#")[0] || (/^#!?\/./.test(to.hash) && to.hash !== page.location.hash) || (to.hash.length > 1 && !!page.getElementById(to.hash.slice(1)))),
    acts,
    autocomplete: own.getAttribute("autocomplete") || "",
    inForm: !!form && method !== "dialog", // that one only closes its dialog
    asksFor: (form ? fields : among()).map((f) => { const names = [...labelsOf(f).map(plain), ...titleOf(f)], code = f.getAttribute("name") || ""; return { type: f.type, name: names[0] || code, words: [...names, code, code.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ")].join(" | "), holds: f.defaultValue || "", autocomplete: f.getAttribute("autocomplete") || "" }; }),
    at: page.URL,
    sendsTo: (form && URL.parse(own.getAttribute("formaction") || form.getAttribute("action") || page.URL, page.baseURI)?.href) || "",
    searchForm: !!search && asks,
    enters: label,
  };
};

/** Is what the pointer found the thing itself, a part of it, or its label? */
export const partOf = (el) => {
  const found = window.__firstTry;
  for (let n = found; n; n = n.assignedSlot || n.parentNode || n.host) if (n === el) return true;
  return !!found && found.closest("label")?.control === el;
};

/** The first piece of it on screen, measured from its own corner. A link over two lines has its middle between them. */
export const firstPiece = (el) => {
  const all = el.getBoundingClientRect();
  const r = [...el.getClientRects()].find((q) => q.width * q.height > 1);
  return r ? [r.x - all.x, r.y - all.y, r.width, r.height] : null;
};

/** What a person sees of the page: how wide and how high, where that begins on a page wider than a phone, and how large it is drawn. */
export const view = () => [visualViewport.width, visualViewport.height, visualViewport.offsetLeft, visualViewport.offsetTop, visualViewport.scale];

/**
 * What scrolls, up and down or `sideways`: the part around what was `named`, or a part that lies over the page or fills the
 * window, or else the page or, if that can't, the largest part within reach. Answers with how much is left, how many screens
 * that is, how much shows at once, how much is behind, a spot where the wheel turns it, and 1 for a part, 2 for a page that
 * cuts off what is in it and may turn it by itself, or 3 if a frame is in front instead. `way` moves it by that much.
 * The last answer is about what else goes on: the boxes of what shows in this part and in each of the others.
 */
export const scrolls = ([sideways, way, named]) => {
  const root = document.scrollingElement || document.documentElement, css = (n) => getComputedStyle(n);
  const { width: wide, height: high, offsetLeft: dx, offsetTop: dy } = visualViewport;
  const [rule, full, inner, at, from, shows, whole] = sideways
    ? ["overflowX", "scrollWidth", "clientWidth", "scrollLeft", dx, wide, innerWidth]
    : ["overflowY", "scrollHeight", "clientHeight", "scrollTop", dy, high, innerHeight];
  const up = (n) => n.assignedSlot || n.parentElement || n.getRootNode().host;
  const all = (n) => [...n.querySelectorAll("*")].flatMap((e) => (e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e]));

  // The window takes over the rule of the page's outermost part, or else of its body.
  const outer = css(document.documentElement)[rule], passed = outer === "visible" ? document.body : null;
  const still = /hidden|clip/.test(passed ? css(passed)[rule] : outer);
  const turns = (n) => n !== root && n !== passed && n[full] - n[inner] > 40 && /auto|scroll/.test(css(n)[rule]) && !(sideways && /^(PRE|CODE|TEXTAREA)$/.test(n.tagName));
  /** How much is behind and how much is left. A part that is laid out backwards starts at its end. */
  const run = (n, most) => {
    const { direction, display, flexDirection } = css(n);
    const back = sideways ? direction === "rtl" : /flex/.test(display) && flexDirection === "column-reverse";
    return [back ? most + n[at] : n[at], back ? -n[at] : most - n[at]];
  };

  /** A part and all around it, from the inside out. */
  const around = (n) => (n ? [n, ...around(up(n))] : []);
  const line = (x, y) => {
    let n = document.elementFromPoint(x, y);
    for (let e; (e = n?.shadowRoot?.elementFromPoint(x, y)) && e !== n;) n = e;
    return around(n);
  };
  const screen = [dx, dy, dx + wide, dy + high];
  const box = (n) => {
    const r = n.getBoundingClientRect();
    return [Math.max(screen[0], r.left), Math.max(screen[1], r.top), Math.min(screen[2], r.right), Math.min(screen[3], r.bottom)];
  };
  const size = ([left, top, right, bottom]) => Math.max(0, right - left) * Math.max(0, bottom - top) / (wide * high);
  /** Not over a frame or a smaller part that would scroll by itself. None: something else lies over it. */
  const spot = (n, [left, top, right, bottom]) => [[.5, .5], [.75, .5], [.25, .5], [.5, .8], [.5, .2], [.95, .5], [.05, .5]]
    .map(([a, b]) => [left + (right - left) * a, top + (bottom - top) * b])
    .find(([x, y]) => { const parts = line(x, y), i = parts.indexOf(n); return i >= 0 && !parts.slice(0, i).some((e) => /^i?frame$/i.test(e.tagName) || turns(e)); });

  const most = still ? 0 : root[full] - whole, goes = most + whole - shows;
  const middle = line(dx + wide / 2, dy + high / 2), fixed = (n) => css(n).position === "fixed";
  // Where the page itself can hardly move, it is an app, and then its main column needn't fill as much of the window.
  const front = middle.find((n, i) => (turns(n) || /^i?frame$/i.test(n.tagName)) && (size(box(n)) >= (goes > shows / 2 ? 0.6 : 0.25) || middle.slice(i).some(fixed)));
  let part = named ? around(named).find(turns) : front && turns(front) ? front : undefined;
  // A page behind a dark cover is not what a person would scroll either.
  if (!named && !front && (goes <= 40 || middle.some((n) => fixed(n) && size(box(n)) > 0.9))) {
    let most = 0;
    for (const n of all(document)) {
      if (!turns(n)) continue;
      const share = size(box(n));
      if (share > most && spot(n, box(n))) [part, most] = [n, share];
    }
  }

  const cuts = (n) => n !== root && /hidden|clip/.test(css(n)[rule]) && n[full] - n[inner] > 40 && size(box(n)) > 0.6;
  const own = part ? run(part, part[full] - part[inner]) : [0, 0], page = still ? [0, 0] : run(root, most);
  page[0] += from;
  page[1] += whole - from - shows;
  if (way) ((way > 0 ? own[1] : own[0]) > 1 ? part : root).scrollBy({ [sideways ? "left" : "top"]: way, behavior: "instant" });
  // At the end of a part, the wheel goes on with the page.
  const piece = part && box(part), tall = part ? (sideways ? piece[2] - piece[0] : piece[3] - piece[1]) : shows, inside = own[1] > 40;
  const left = inside ? own[1] : own[1] + page[1];
  const [x, y] = spot(part || root, piece || screen) || [dx + wide / 2, dy + high / 2];
  const kind = part ? 1 : front ? 3 : most <= 40 && ((still && root[full] - whole > 40) || middle.some(cuts)) && !document.querySelector("#first-try-window") ? 2 : 0;
  const others = sideways || way ? [] : all(document).filter((n) => n !== part && n.tagName !== "TEXTAREA" && turns(n) && run(n, n[full] - n[inner])[1] > 40).map((n) => [n, box(n)])
    .filter(([n, b]) => b[2] - b[0] >= 100 && b[3] - b[1] >= 60 && spot(n, b)).sort(([, a], [, b]) => size(b) - size(a)).slice(0, 3);
  const what = [left > 40 ? [part || root, piece || screen] : [], ...others].map(([n, b]) => (n ? [n, ...all(n)] : []).map((e) => e.getBoundingClientRect())
    .filter((r) => r.width && r.height && r.left < b[2] && r.right > b[0] && r.top < b[3] && r.bottom > b[1]).slice(0, 40).map((r) => [r.x, r.y, r.width, r.height].map((v) => Math.round(v) || 0).join()));
  return [left, left / (inside ? tall : shows), tall, own[0] + page[0], Math.round(x - dx), Math.round(y - dy), kind, what];
};

/**
 * What the page itself keeps out of sight although it has a size: cut off by a part around it, such as a closed answer, or
 * faded out, such as a closed dialog. Each comes with its box and, if something visible has the very same box, with its words.
 * Words without a box are what a film or a drawing says to browsers that can't show it. They come with the boxes around them.
 */
export const unseen = () => {
  const up = (n) => n.assignedSlot || n.parentElement || n.getRootNode().host;
  const all = (n) => [...n.querySelectorAll("*")].flatMap((e) => (e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e]));
  const read = new Map();
  const css = (n) => read.get(n) || (read.set(n, getComputedStyle(n)), read.get(n));
  const pageScrolls = css(document.documentElement).overflowX === "visible"; // then the body's own rule is the window's
  // Some things can't be seen and are there all the same: a link that covers a whole card, or a field for files over a drawn
  // one. Of what can't be pressed either, only a check box counts. A drawn one hides the real one, which has the state.
  const press = "a,button,input,select,textarea,label,summary,[role=button],[role=link]";
  // What blinks is only away for a moment. A picture that takes turns with others is away for longer.
  const blinks = (n) => n.getAnimations().some(({ effect: e }) => e?.getTiming().iterations === Infinity && e.getTiming().duration <= 2500 && e.getKeyframes().some((k) => k.opacity > 0));
  const faded = (n) => css(n).opacity === "0" && !blinks(n) && !(css(n).pointerEvents === "none" ? n.matches("[type=checkbox],[type=radio],[role=switch]") : n.matches(press) || (!n.textContent.trim() && n.querySelector(press)));
  /** A mask that leaves nothing, as around a menu that opens by growing: a circle without a radius, or a shape without a height or a width. */
  const masked = (mask) => {
    const spots = mask.startsWith("polygon") ? [...mask.matchAll(/(-?[\d.]+(?:px|%)) (-?[\d.]+(?:px|%))/g)] : [];
    return /^(circle|ellipse)\(0(px|%)|^inset\([^r]*\b100%/.test(mask) || (spots.length > 2 && [1, 2].some((i) => spots.every((s) => s[i] === spots[0][i])));
  };
  const [gone, seen, films, long] = [new Map(), new Map(), [], []], place = document.createRange(), view = visualViewport;
  // Of a long text in one piece only the lines on screen count, and the list has all of it. So the page says which of its
  // letters show: those between two heights, judged by the middle of their line.
  const letters = (s) => s.replace(/[\s"'\\]+/g, "");
  const pieces = (n) => (n.nodeType === 3 ? [n] : n.nodeType !== 1 || /^(script|style|template)$/.test(n.localName) ? [] : [...(n.assignedNodes?.().length ? n.assignedNodes() : (n.shadowRoot || n).childNodes)].flatMap(pieces));
  const linesOf = (t) => { place.selectNodeContents(t); return [...place.getClientRects()]; };
  const above = (t, y) => {
    const lines = linesOf(t), half = lines[0].height / 2;
    if (lines.at(-1).bottom - half <= y) return t.length;
    let low = 0;
    for (let end = t.length; low < end;) {
      const mid = (low + end) >> 1;
      place.setStart(t, 0);
      place.setEnd(t, mid + 1);
      if (place.getBoundingClientRect().bottom - half > y) end = mid; else low = mid + 1;
    }
    return low;
  };
  const shows = (el, from, to) => {
    let said = "", first = 0, last = 0;
    for (const t of pieces(el)) {
      const lines = t.data.trim() ? linesOf(t) : [];
      if (!lines.length) continue;
      if (lines.some((l, i) => i && l.bottom < lines[i - 1].top)) return; // it goes on at the top of a second column
      const [a, b] = [above(t, from), above(t, to)];
      if (letters(t.data.slice(a, b))) {
        if (!last) first = said.length + letters(t.data.slice(0, a)).length;
        last = said.length + letters(t.data.slice(0, b)).length;
      }
      said += letters(t.data);
    }
    if (first || last < said.length) long.push([at(el.getBoundingClientRect()), said, null, [first, last]]);
  };
  /** What the list puts into the line of a part itself: its own words, and those of plain pieces in the middle of them. */
  const speaks = (n) => [...(n.shadowRoot || n).childNodes].some((c) => (c.nodeType === 3 ? c.data.trim() : c.nodeType === 1 && c.childNodes.length === 1 && c.firstChild.nodeType === 3 && css(c).display === "inline"));
  const at = (r) => [r.x, r.y, r.width, r.height].map((v) => Math.round(v) || 0).join();
  // A closed menu of a part of its own may have no place for its content at all. The browser still lists it, without a size.
  const shut = [];
  for (const el of all(document)) {
    if (/^(canvas|video|audio|object|iframe)$/.test(el.localName)) {
      const said = [...el.childNodes].filter((c) => c.nodeType === 3 && (place.selectNodeContents(c), !place.getClientRects().length)).map((c) => c.data).join(" ").trim(), around = [];
      if (said) { for (let n = el; n; n = up(n)) around.push(at(n.getBoundingClientRect())); films.push(["", said, around]); }
    }
    if (el.assignedSlot) for (let n = el.assignedSlot; n; n = up(n)) if (css(n).display === "none") { shut.push(el, ...all(el)); break; }
    const r = el.getBoundingClientRect();
    if (!(r.width || r.height) || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
    let { left, top, right, bottom } = r, closed = false, how = css(el).position, [from, to] = [view.offsetTop, view.offsetTop + view.height];
    for (let n = el, onTop = false; n && n !== document.documentElement && !onTop; n = up(n)) {
      const s = css(n);
      closed ||= faded(n) || masked(s.clipPath);
      onTop = n.matches(":modal, :popover-open, :fullscreen"); // no part around it cuts that off
      if (n === el || s.display === "contents") continue;
      // Something fixed or placed freely is cut off only by the part it is placed in.
      const holds = [s.transform, s.filter, s.perspective].some((v) => v !== "none") || /paint|layout|strict|content/.test(s.contain);
      if (!holds && (how === "fixed" || (how === "absolute" && s.position === "static"))) continue;
      how = s.position;
      if (s.display === "inline" || (n === document.body && pageScrolls)) continue;
      const box = n.getBoundingClientRect();
      if (s.overflowX !== "visible") [left, right] = [Math.max(left, box.left), Math.min(right, box.right)];
      if (s.overflowY !== "visible") [top, bottom, from, to] = [Math.max(top, box.top), Math.min(bottom, box.bottom), Math.max(from, box.top), Math.min(to, box.bottom)];
    }
    const out = closed || right - left < Math.min(8, r.width || 1) || bottom - top < Math.min(8, r.height || 1);
    const cuts = css(el).overflowY !== "visible" && el.scrollHeight - el.clientHeight > 4;
    if (!out && (cuts || r.top < from || r.bottom > to) && speaks(el)) shows(el, ...(cuts ? [Math.max(from, r.top), Math.min(to, r.bottom)] : [from, to]));
    const [key, map] = [at(r), out ? gone : seen];
    map.set(key, [...(map.get(key) || []), el]);
  }
  const text = (n) => (n.nodeType === 3 ? n.data : /^(script|style|template)$/.test(n.localName) ? "" : [...n.childNodes].map(text).join(""));
  const words = (n) => (text(n).trim() || ["alt", "aria-label", "title"].map((a) => n.getAttribute(a)).find(Boolean) || "").replace(/\s+/g, " ").trim().slice(0, 120);
  // What moves is somewhere else by the time the list is made. If nobody can see it, its words say which line it is.
  const moves = (n) => { for (let e = n; e; e = up(e)) if (e.getAnimations().length) return true; return false; };
  const moving = [...gone.values()].flat().filter(moves).map(words).filter(Boolean), said = new Set(moving.length ? [...seen.values()].flat().map(words) : []);
  return [...films, ...long, ["~", moving.filter((w) => !said.has(w))], ["0,0,0,0", shut.map(words).filter(Boolean)], ...[...gone].map(([box, parts]) => {
    if (!seen.has(box)) return [box];
    const shown = seen.get(box).map(words);
    return [box, parts.map(words).filter((w) => w && !shown.includes(w))];
  })];
};
