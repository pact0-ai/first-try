import { test } from "node:test";
import assert from "node:assert/strict";
import * as rules from "../skills/first-try/rules.mjs";
const { landingRefusal, addressRefusal } = rules;
import { linkRefusal, tapRefusal, typeRefusal, keyRefusal, sameSite, withoutEcho, maySend, keyMaySend } from "../skills/first-try/rules.mjs";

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

test("every way to ask for a card is personal, and a card in a game or on a board is not", () => {
  const field = (name) => ({ tag: "input", type: "text", name, words: `${name} `, href: "", autocomplete: "", inForm: true });
  for (const name of ["Number on card", "Name on your card", "Card expiry", "Card expiration date", "Expiry date of your card", "Your card number", "Cardholder", "Cardholder name", "Card security code", "Number on the front of your card", "Card CVC", "Namn på kortet", "Kortinnehavare", "Karteninhaber", "Name auf der Karte", "Nom sur la carte", "Nombre en la tarjeta"]) assert.match(typeRefusal(field(name)) ?? "", /something personal/, name);
  for (const name of ["Card title", "Card name", "Name of the card", "Add a card", "Front of card", "Search cards by name", "Number of cards", "Cards per player", "Rubrik på kortet", "Text på kortet", "Titre de la carte"]) assert.equal(typeRefusal(field(name)), undefined, name);
});

test("personal fields are never filled in", () => {
  for (const type of ["password", "email", "tel", "file"]) assert.ok(typeRefusal({ tag: "input", type, name: "x", autocomplete: "" }), type);
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "Card number", autocomplete: "cc-number" }));
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "Card number", autocomplete: "" }));
  assert.equal(typeRefusal({ tag: "input", type: "text", name: "Guess a word", autocomplete: "" }), undefined);
  assert.equal(typeRefusal({ tag: "input", type: "search", name: "Search", autocomplete: "" }), undefined);
});

test("a field is personal by what it asks for, not by a word it shares", () => {
  const asks = (name) => typeRefusal({ tag: "input", type: "text", name, words: `${name} | ${name}`, autocomplete: "" });
  for (const name of `Email | E mail | Your mail | you@example.com | Phone | Mobile number | Telephone | WhatsApp number | Contact number | Card | Credit card | Debit card number | Name on card | Cardholder name | CVV2 | Valid thru | Security code | MM/YY | Account number | Sort code
    | SSN | Passport number | Password | Passcode | PIN | One-time code | Verification code | Address | Street address | Home address | Mailadress | Epost | Mobilnummer | Gatuadress | Kort | Emailadresse | Handynummer | Straße und Hausnummer
    | Address (street, city) | Address: street, postcode, city | Straße, PLZ/Ort | Address, city / zip | Gatuadress, postnummer/ort | Street address, town and zip | Search by email | Find my order by phone number | Home address, city and postcode | Delivery address (street, city) | Kreditkarte | Card # | Card nr | Your card | My card | Kortnr | Telefonnr | Kennwort | Votre mail | Carte bancaire | Adresse postale | Móvil | Domicilio | Dirección`.split("|")) assert.ok(asks(name.trim()), name);
  for (const name of `Enter a title for this card… | Card name | Front of card | Add a card | Search for a card | Web address | Enter your site's address | Your website's address | IP address or domain | Wallet address | Phone model | Password length
    | City or address | Enter a city, address or landmark | Text on your card | Address or postcode | Address, city or place | Postcode / address | Address, city or zip | Stadt oder Adresse | Search city or address | Find an address | Email subject | Postcode | Purchase price | Gross pay | Send to | Your name | Dirección URL | Adresse der Website | Adress till sidan | Palabra clave`.split("|")) assert.equal(asks(name.trim()), undefined, name);
  assert.ok(typeRefusal({ tag: "input", type: "email", name: "Search", autocomplete: "" }), "the field itself says what it wants");
  assert.ok(typeRefusal({ tag: "input", type: "text", name: "City or address", autocomplete: "street-address" }));
});

test("a form that only asks you to choose may go on, in a build on this computer", () => {
  const next = { ...button, type: "submit", name: "Next", inForm: true, asksFor: [{ type: "radio", name: "Email me", words: "Email me" }], at: "http://localhost:3000/cakes", sendsTo: "http://localhost:3000/size" };
  assert.equal(tapRefusal(next, "http://localhost:3000/cakes"), undefined);
  assert.ok(tapRefusal(next, "https://example.com/cakes"), "not on a public site");
  assert.ok(tapRefusal(next), "not when nobody says where it is");
  assert.ok(tapRefusal({ ...next, at: "https://example.com/form" }, "http://localhost:3000/cakes"), "not if the form is someone else's, shown inside the page");
  assert.ok(tapRefusal({ ...next, sendsTo: "https://example.com/size" }, "http://localhost:3000/cakes"), "not if it sends the choice elsewhere");
  assert.ok(tapRefusal({ ...next, asksFor: undefined }, "http://localhost:3000/cakes"), "not if nobody knows what it asks for");
  assert.ok(tapRefusal({ ...next, name: "Place order" }, "http://localhost:3000/cakes"), "not if it buys something");
});

test("an ordinary form may be sent in a build on this computer, and nowhere else", () => {
  const local = "http://localhost:3000/notes", text = (name, more) => ({ type: "text", name, words: name, holds: "", autocomplete: "", ...more });
  const save = { ...button, type: "submit", name: "Save", inForm: true, asksFor: [text("Title"), text("Your name"), { type: "textarea", name: "Your note" }, { type: "select-one", name: "Color" }], at: local, sendsTo: "http://localhost:3000/saved" };
  const field = { tag: "input", type: "text", name: "Title", inForm: true, asksFor: save.asksFor, at: local, sendsTo: save.sendsTo };
  for (const name of ["Save", "Save note", "Add", "Add task", "Create", "Create board", "Update", "Next", "Continue", "Submit", "Send", "Send message", "Send my answer", "Submit answers", "Send feedback", "Submit link", "Submit your score", "Skicka", "Skicka in", "Skicka meddelande", "Absenden", "Abschicken", "Nachricht senden", "Envoyer", "Envoyer le message", "Enviar", "Enviar mensaje", ""]) {
    assert.equal(tapRefusal({ ...save, name }, local), undefined, `“${name}”`);
    assert.equal(tapRefusal({ ...save, type: "button", name }, local), undefined, `“${name}”, sent by a script`);
    assert.equal(tapRefusal({ ...save, type: "button", name, inForm: false, asksFor: [], sendsTo: "" }, local), undefined, `“${name}” without a form around it`);
    assert.equal(keyRefusal("Enter", { ...field, enters: name }, local), undefined, `Enter for “${name}”`);
    for (const start of ["https://example.com/notes", undefined]) {
      assert.ok(tapRefusal({ ...save, name, at: start ?? local, sendsTo: start ?? local }, start), `“${name}” on a live site`);
      assert.match(keyRefusal("Enter", { ...field, enters: name, at: start ?? local, sendsTo: start ?? local }, start), /would send a form/);
    }
  }
  for (const name of ["Sign up", "Log in", "Buy now", "Place order", "Pay", "Delete", "Delete note", "Post", "Publish", "Subscribe", "Send invites", "Send money", "Send to Anna", "Send code", "Send link", "Send text", "Send request", "Book", "Join", "Submit order", "Submit payment", "Submit application", "Add comment"]) {
    assert.ok(tapRefusal({ ...save, name }, local), name);
    assert.ok(tapRefusal({ ...save, type: "button", name, inForm: false }, local), name);
    assert.ok(keyRefusal("Enter", { ...field, enters: name }, local), name);
  }
  for (const [more, says, why] of [[{ at: "http://localhost:4000/notes" }, /another site/, "a form of another site inside the page"], [{ sendsTo: "http://localhost:4000/saved" }, /another site/, "one that goes elsewhere"], [{ sendsTo: "" }, /send a form|sends a form/, "one that goes nobody knows where"], [{ asksFor: undefined }, /send a form|sends a form/, "one nobody could read"]]) {
    assert.match(tapRefusal({ ...save, ...more }, local), says, why);
    assert.match(keyRefusal("Enter", { ...field, ...more, enters: "Save" }, local), says, why);
  }
  for (const asked of [text("Email"), { type: "email", name: "Where to" }, { type: "password", name: "Secret" }, { type: "tel", name: "Call me" }, { type: "file", name: "Picture" }, text("Street address"), text("Card number"), text("Who", { autocomplete: "email" }), text("To"), text("To:"), { type: "select-one", name: "To" }, text("Cc"), text("Recipients"), { type: "select-one", name: "Recipient" }, text("Invite"), text("An"), text("Destinataire")]) {
    assert.match(tapRefusal({ ...save, asksFor: [...save.asksFor, asked] }, local), /asks for something personal/, asked.name);
    assert.match(keyRefusal("Enter", { ...field, asksFor: [...save.asksFor, asked], enters: "Save" }, local), /asks for something personal/, asked.name);
    assert.ok(tapRefusal({ ...save, type: "button", name: "Send", asksFor: [...save.asksFor, asked] }, local), "nor if a script sends it");
  }
  for (const name of ["Invite", "Invite people", "Create invite", "Add friend", "Add a friend", "Bjud in", "Freunde einladen", "Inviter", "Invitar"]) {
    assert.match(tapRefusal({ ...save, name }, local), /who gets it/, `“${name}” reaches somebody`);
    assert.match(keyRefusal("Enter", { ...field, enters: name }, local), /who gets it/, name);
    assert.equal(maySend({ ...save, type: "button", name }, local), false, `“${name}”, sent by a script`);
    for (const start of [local, "https://example.com/notes"]) assert.equal(tapRefusal({ ...button, name, inForm: false, at: start }, start), undefined, `“${name}” outside a form only opens one`);
  }
  for (const [asked, name] of [[[text("From"), text("To")], "Convert"], [[{ type: "date", name: "From" }, { type: "date", name: "To" }], "Show"], [[{ type: "select-one", name: "To" }, { type: "number", name: "Amount" }], "Convert"]]) assert.equal(tapRefusal({ ...save, asksFor: asked, name }, local), undefined, "from here to there is nobody's address");
  for (const name of ["Send", "Send it", "Skicka", "Absenden", "Envoyer", "Enviar"]) {
    assert.match(tapRefusal({ ...save, asksFor: [text("To"), text("Your words")], name }, local), /who gets it/, `“${name}” with a “To” goes to somebody, also in one line`);
    assert.match(keyRefusal("Enter", { ...field, asksFor: [text("To"), text("Your words")], enters: name }, local), /who gets it/, name);
  }
  assert.match(tapRefusal({ ...save, name: "", asksFor: [] }, local), /doesn't say what/);
  for (const start of [local, "https://example.com/notes"]) assert.ok(tapRefusal({ ...save, name: "Send link", asksFor: undefined, searchForm: true, at: start, sendsTo: start }, start), "in a search only the plain words are the search's own");
  assert.equal(tapRefusal({ ...save, name: "Done", asksFor: [] }, local), undefined, "nothing to fill in, and its words are harmless");
  assert.ok(tapRefusal({ ...save, name: "", asksFor: [] }, local), "nothing to fill in, and no words to judge");
});

const LOCAL = "http://localhost:3000/notes", asks = (type, name, more) => ({ type, name, words: name, holds: "", autocomplete: "", ...more });
const saves = (name, asksFor, more) => ({ ...button, type: "submit", name, words: name, inForm: true, asksFor, at: LOCAL, sendsTo: "http://localhost:3000/saved", ...more });

test("a form that a script handles goes nowhere else, whatever stands in for its address", () => {
  const title = asks("text", "Title"), field = { tag: "input", type: "text", name: "Title", inForm: true, asksFor: [title], at: LOCAL, enters: "Save note" };
  for (const sendsTo of ["javascript:throw new Error('A React form was unexpectedly submitted.')", "javascript:void(0)"]) {
    const save = saves("Save note", [title], { sendsTo });
    assert.equal(tapRefusal(save, LOCAL), undefined, sendsTo);
    assert.equal(keyRefusal("Enter", { ...field, sendsTo }, LOCAL), undefined, sendsTo);
    assert.equal(maySend(save, LOCAL), true, sendsTo);
    assert.match(tapRefusal({ ...save, asksFor: [title, asks("text", "Email")] }, LOCAL), /something personal/);
    assert.match(tapRefusal({ ...save, at: "http://localhost:4000/notes" }, LOCAL), /another site/, "a form of another site inside the page");
    for (const start of ["https://example.com/notes", undefined]) assert.match(tapRefusal({ ...save, at: start ?? LOCAL }, start), /sends a form/, "a live site");
  }
});

test("what the visitor wrote isn't what the page asks for", () => {
  // React keeps what is typed as the field's own first value, as if the page had put it there.
  for (const typed of ["Email Anna about the trip", "Renew my passport", "Write a short email to my landlord", "What is your address?"]) {
    const field = { tag: "input", type: "text", name: "New task", words: "New task", autocomplete: "", holds: typed, inForm: true, asksFor: [asks("text", "New task", { holds: typed })], at: LOCAL, sendsTo: LOCAL, enters: "Add" };
    const add = saves("Add", field.asksFor);
    assert.ok(tapRefusal(add, LOCAL), "if the page wrote it, it says what the field is for");
    assert.equal(tapRefusal(withoutEcho(add, [typed]), LOCAL), undefined, typed);
    assert.equal(maySend(withoutEcho(add, ["Buy milk", typed]), LOCAL), true, typed);
    assert.equal(keyRefusal("Enter", withoutEcho(field, [typed]), LOCAL), undefined, typed);
    assert.equal(typeRefusal(withoutEcho(field, [typed])), undefined, "it can be put right");
    assert.ok(tapRefusal(withoutEcho(add, ["Email Anna"]), LOCAL), "only as the visitor wrote it");
  }
  for (const more of [{ name: "Email", words: "Email" }, { type: "email" }, { autocomplete: "email" }]) assert.ok(tapRefusal(withoutEcho(saves("Add", [asks("text", "New task", { holds: "Hi", ...more })]), ["Hi"]), LOCAL), "the field still says what it wants");
  assert.ok(typeRefusal(withoutEcho({ tag: "input", type: "text", name: "Contact", words: "Contact", holds: "you@example.com" }, ["Hi"])), "an address that the page put there");
});

test("ordinary words for keeping something are fine in a build on this computer", () => {
  const text = asks("text", "Title");
  for (const name of ["Create Post", "Update Post", "Save post", "Add a new post", "Edit blog post", "New post", "Add Book", "Create Book", "Update book", "Save your book", "Submit Quiz", "Submit test", "Submit the poll", "Submit survey", "Submit rating", "Submit response", "Submit task", "Submit item", "Create Guest book", "Update Guest book", "Save guest book", "Add guest book entry", "New guest book entry", "Write in the guest book", "Write in guest book", "Sign the guest book", "Sign our guest book", "Open guest book"]) {
    assert.equal(tapRefusal(saves(name, [text]), LOCAL), undefined, `“${name}”`);
    assert.equal(keyRefusal("Enter", { tag: "input", type: "text", name: "Title", inForm: true, asksFor: [text], at: LOCAL, sendsTo: LOCAL, enters: name }, LOCAL), undefined, `Enter for “${name}”`);
    assert.ok(tapRefusal(saves(name, [text], { at: "https://example.com/", sendsTo: "https://example.com/" }), "https://example.com/"), `“${name}” on a live site`);
  }
  // Its name in the code is judged as well. A visitor doesn't see that one.
  for (const code of ["submit_task", "submit-form", "btn_submit", "submit_btn", "btn-submit", "add_post", "new_post"]) assert.equal(tapRefusal(saves("Add", [text], { words: `Add | ${code} | ${code.replace(/[_-]/g, " ")}` }), LOCAL), undefined, code);
  for (const name of ["Post", "Post comment", "Publish post", "Save and post", "Post it", "Book", "Book a table", "Book now", "Submit order", "Submit payment", "Submit application", "Submit review", "Submit booking", "Send request", "Send code", "Send link", "Add comment", "Destroy", "1 guest Book", "2 adults, 1 guest Book now", "$45 per guest Book", "Destroy this todo", "Destroy this post", "Destroy this book", "1 guest Book", "2 adults, 1 guest Book now", "$45 per guest Book"]) assert.ok(tapRefusal(saves(name, [text]), LOCAL), `“${name}”`);
  for (const code of ["submit_order", "send_link", "post_comment"]) assert.ok(tapRefusal(saves("Go", [text], { words: `Go | ${code} | ${code.replace(/_/g, " ")}` }), LOCAL), code);
});

test("a choice may send its form at once, if it is harmless itself, and what it is called and the form's button are too", () => {
  const list = (more) => ({ tag: "select", type: "select-one", name: "State", words: "State", choice: "Done", inForm: true, asksFor: [asks("select-one", "State")], at: LOCAL, sendsTo: LOCAL, enters: "", ...more });
  const box = (more) => list({ tag: "input", type: "checkbox", name: "Done", words: "Done", choice: "", ...more });
  for (const el of [list(), list({ enters: "Update" }), list({ enters: "Submit" }), list({ enters: "Go" }), list({ enters: "Yes", entersAsked: "Keep this project?" }), list({ type: "select-multiple" }), box(), box({ enters: "Save" }), box({ type: "radio", name: "4 stars", words: "4 stars" })]) assert.equal(maySend(el, LOCAL), true, JSON.stringify(el));
  for (const el of [list({ choice: "Delete" }), list({ name: "Delete a task" }), list({ words: "State | delete_task | delete task" }), list({ enters: "Place order" }), list({ enters: "Publish" }), list({ enters: "Yes", entersAsked: "Delete this project?" }), box({ enters: "Yes", entersAsked: "Do you want to buy it?" }), box({ enters: "Buy now" }), box({ name: "Delete it", words: "Delete it" }), box({ type: "radio", enters: "Place order" }), list({ inForm: false }), list({ asksFor: [asks("text", "Email")] })]) assert.equal(maySend(el, LOCAL), false, JSON.stringify(el));
  assert.equal(maySend(list({ at: "https://example.com/", sendsTo: "https://example.com/" }), "https://example.com/"), false, "on a live site");
  // Frameworks name a field after its record: the status of a book or of a post, which books and posts nothing.
  const coded = (code) => `State | ${code} | ${code.replace(/[_-]+/g, " ")}`;
  for (const code of ["book[status]", "post[status]", "book[shelf]", "post[category_id]", "book_status", "post-status", "book_id", "post_category", "book-rating", "blog_post[status]", "book[]", "book[finished]", "post[comment_status]", "order_status", "order[status]"]) {
    assert.equal(maySend(list({ words: coded(code) }), LOCAL), true, code);
    for (const start of [LOCAL, "https://example.com/"]) assert.equal(tapRefusal({ tag: "input", type: "radio", acts: true, name: "4 stars", words: coded(code).replace("State", "4 stars"), inForm: true, asksFor: [], at: start, sendsTo: start }, start), undefined, `a circle that acts at once, ${code}`);
    assert.equal(maySend(box({ type: "radio", name: "4 stars", words: coded(code).replace("State", "4 stars") }), LOCAL), true, `a circle, ${code}`);
  }
  assert.equal(maySend(list({ words: "State | postStatus | post Status" }), LOCAL), true);
  for (const code of ["book_now", "post_comment", "delete_post", "delete_post_ids", "publish_book", "post_now", "post_to_feed", "book_room", "post_publicly", "post_everywhere", "post[now]", "book[now]", "post[to_feed]", "post[publish]"]) assert.equal(maySend(list({ words: coded(code) }), LOCAL), false, code);
  // What a button says is no name in the code.
  for (const name of ["Post status", "Book status"]) for (const start of [LOCAL, "https://example.com/"]) assert.ok(tapRefusal({ ...button, name, words: name, at: start }, start), name);
});

test("a box to tick is named after a thing, such as a task on a list, and only a bare deed is one", () => {
  const box = (name, more) => ({ tag: "input", type: "checkbox", name, words: `${name} | done`, inForm: false, asksFor: [], at: LOCAL, sendsTo: LOCAL, enters: "", ...more });
  const made = { tag: "button", type: "button", role: "checkbox", presses: true }; // as in many kits: a button with the role of a box
  const row = { inForm: true, asksFor: [asks("checkbox", "Done")] };
  for (const name of ["Buy milk", "Pay the rent", "Book flights", "Send the invoice to Ada", "Delete old photos", "Sign up for yoga", "Publish the blog", "Köp mjölk", "Rechnung bezahlen"]) {
    for (const more of [{}, made]) {
      assert.equal(tapRefusal(box(name, more), LOCAL), undefined, name);
      assert.ok(tapRefusal(box(name, { at: "https://example.com/", ...more }), "https://example.com/"), `${name} on a live site`);
    }
    for (const more of [row, { ...row, ...made }]) assert.equal(maySend(box(name, more), LOCAL), true, `${name}, sent at once`);
    assert.equal(keyRefusal("Space", box(name), LOCAL), undefined, `Space on ${name}`);
    // A switch is a setting, and does what it says. So does a button.
    for (const more of [{ role: "switch" }, { ...made, role: "switch" }, { ...made, role: "" }]) assert.ok(tapRefusal(box(name, more), LOCAL), `${name}: ${JSON.stringify(more)}`);
  }
  // How much, how often, how fast and for how much is no thing, nor is what every account has.
  for (const name of ["Delete", "Delete it", "Yes, delete it", "Delete my account", "Buy now", "Pay now", "Subscribe", "Sign up", "Sign in", "Create profile", "Créer mon compte", "Delete everything", "Yes, delete everything permanently", "Delete forever", "Delete all data", "Delete selected items", "Pay 5 euros", "Pay 10 USD a month", "Subscribe for a year", "Subscribe to the newsletter", "Sign up for updates", "Radera allt", "Ta bort alla för alltid", "Alles löschen", "Konto endgültig löschen", "Tout supprimer", "Eliminar todo", "Pagar ahora"]) {
    for (const more of [{}, made]) assert.ok(tapRefusal(box(name, more), LOCAL), name);
    assert.equal(maySend(box(name, row), LOCAL), false, `${name}, sent at once`);
  }
  // One that points at what is on the page does something to that, and is no task either.
  for (const name of ["Publish this article", "Delete this task", "Delete this project", "Send these photos", "Dieses Projekt löschen", "Publicera den här sidan", "Radera denna uppgift", "Supprimer cette page", "Eliminar esta tarea"]) for (const more of [{}, made]) assert.ok(tapRefusal(box(name, more), LOCAL), name);
  for (const name of ["Pay the rent this week", "Book flights this month", "Pay this month's rent", "Send this week's report", "Buy a gift this weekend", "Pagar el alquiler esta semana", "Miete diese Woche bezahlen"]) assert.equal(tapRefusal(box(name), LOCAL), undefined, name);
  // The form's own button is no task.
  for (const enters of ["Book a table", "Place order", "Delete old photos"]) assert.equal(maySend(box("Window seat", { ...row, enters }), LOCAL), false, enters);
});

test("what is chosen or switched on by hand may send its form only if the form's button is harmless", () => {
  for (const role of ["checkbox", "switch", "radio", "option", "menuitemcheckbox", "menuitemradio"]) {
    const el = { tag: "button", type: "button", role, name: "Blue", words: "Blue", inForm: true, asksFor: [], at: LOCAL, sendsTo: LOCAL };
    assert.equal(maySend({ ...el, enters: "Save" }, LOCAL), true, role);
    for (const enters of ["Buy now", "Delete my account"]) assert.equal(maySend({ ...el, enters }, LOCAL), false, `${role}, ${enters}`);
  }
});

test("only a key that presses something may send a form", () => {
  const field = { tag: "input", type: "text", name: "Title", words: "Title", inForm: true, asksFor: [asks("text", "Title")], at: LOCAL, sendsTo: LOCAL, enters: "Save" }, stars = { ...field, type: "radio", name: "Keep", words: "Keep", enters: "" };
  for (const key of ["Enter", "NumpadEnter"]) assert.equal(keyMaySend(key, field, LOCAL), true, key);
  assert.equal(keyMaySend("Space", stars, LOCAL), true);
  assert.equal(keyMaySend("Enter", { ...stars, name: "Delete", words: "Delete", enters: "Save" }, LOCAL), true, "beside a choice, Enter presses the form's button");
  assert.equal(keyMaySend("Enter", { ...field, type: "button", name: "Add a line", words: "Add a line" }, LOCAL), true);
  assert.equal(keyMaySend("Space", { ...field, type: "submit", name: "Save" }, LOCAL), true);
  // An arrow chooses the next one, and nobody has judged that. A letter belongs to the field.
  for (const [key, focus] of [["ArrowDown", stars], ["ArrowRight", stars], ["a", field], ["Space", field], ["Backspace", field], ["Tab", field], ["Space", { ...stars, name: "Delete", words: "Delete" }], ["Enter", { tag: "iframe" }], ["Enter", { ...field, type: "button", name: "Invite", words: "Invite" }], ["Enter", { ...field, type: "submit", name: "Invite", words: "Invite" }]]) assert.equal(keyMaySend(key, focus, LOCAL), false, `${key} on ${focus.name}`);
});

test("from one day to another, or from one language to another, is nobody's address", () => {
  const notes = asks("textarea", "Notes"), pair = (type) => [asks(type, "From"), asks(type, "To")];
  for (const type of ["date", "time", "datetime-local", "month", "week"]) for (const name of ["Save", "Send", "Request leave"]) assert.equal(tapRefusal(saves(name, [...pair(type), notes]), LOCAL), undefined, `${type}, “${name}”`);
  for (const name of ["Translate", "Übersetzen", "Översätt", "Traduire", "Traducir"]) assert.equal(tapRefusal(saves(name, [asks("textarea", "Text"), ...pair("select-one")]), LOCAL), undefined, name);
  for (const [name, asksFor] of [["Save", [...pair("select-one"), notes]], ["Send", [...pair("select-one"), notes]], ["Send translation", [...pair("select-one"), notes]], ["Translate and send", [...pair("select-one"), notes]], ["Send", [asks("number", "To"), notes]], ["Save", [asks("date", "Day"), asks("text", "To"), notes]], ["Translate", [asks("textarea", "Text"), asks("text", "Recipient")]]])
    assert.match(tapRefusal(saves(name, asksFor), LOCAL), /who gets it/, `“${name}” with ${asksFor.map((f) => `${f.name} (${f.type})`).join(", ")}`);
});

test("a card on a board is no bank card in German or Spanish either", () => {
  const personal = (name) => typeRefusal({ tag: "input", type: "text", name, words: name, autocomplete: "" });
  for (const name of `Neue Karte | Titel der Karte | Name der Karte | Vorderseite der Karte | Text auf der Karte | Karte suchen | Karten pro Spieler | Anzahl der Karten | Landkarte | Speisekarte | Ort auf der Karte | Zahlen auf der Karte | Karte hinzufügen | Rückseite der Karte | Name des Ortes auf der Karte
    | Nueva tarjeta | Título de la tarjeta | Texto de la tarjeta | Nombre de la tarjeta | Añadir tarjeta | Buscar tarjeta | Número de tarjetas | Reverso de la tarjeta | Color de la tarjeta | Texto que aparece en la tarjeta | Nombre del proyecto en la tarjeta`.split("|")) assert.equal(personal(name.trim()), undefined, name);
  for (const name of `Karte | Karte: | Karte * | Ihre Karte | Deine Karte | Kreditkarte | Kreditkarten-Nr. | Kreditkartennummer | Kartennummer | Karten-Nr. | Kartennr | Karteninhaber | Karteninhaberin | Bankkarte | EC-Karte | Debitkarte | Girokarte | Name auf der Karte | Name auf Ihrer Karte | Nummer der Karte | Inhaber der Karte | Ablaufdatum der Karte | Gültigkeit der Karte | Sicherheitscode der Karte | Prüfnummer auf der Karte | Karte Nr. | Karte gültig bis | Kartendaten | Kartenprüfnummer | Karte (CVV) | Karte Nummer | Nummer auf Karte | Ablaufdatum Karte | Visa-Karte | Maestro-Karte | Vorname auf der Karte | Name (wie auf der Karte) | Name, wie er auf der Karte steht
    | Tarjeta | Tarjeta: | Tarjeta * | Tu tarjeta | Su tarjeta | Tarjeta de crédito | Tarjeta de credito | Tarjeta de débito | Tarjeta bancaria | Número de tarjeta | Numero de tarjeta | Número de la tarjeta | Nº de tarjeta | Núm. de tarjeta | Titular de la tarjeta | Nombre en la tarjeta | Nombre del titular de la tarjeta | Vencimiento de la tarjeta | Caducidad de la tarjeta | Código de seguridad de la tarjeta | Datos de la tarjeta | Datos de tu tarjeta | Número tarjeta | Tarjeta crédito | Tarjeta (CVV) | Tarjeta válida hasta | Nro. de tarjeta | Titular tarjeta | Tarjeta de pago | Tarjeta Visa | Últimos 4 dígitos de la tarjeta | Nombre como aparece en la tarjeta | Nombre y apellido como figura en la tarjeta | Nombre y apellidos (tal como aparecen en la tarjeta) | Nombre completo que figura en la tarjeta | Nombre impreso en la tarjeta`.split("|")) assert.ok(personal(name.trim()), name);
  // What stands in the field as an example, or beside it, may be about anything.
  const beside = (name, example) => typeRefusal({ tag: "input", type: "text", name, words: `${name} | ${example}`, autocomplete: "" });
  for (const [name, example] of [["Titel der Karte", "z. B. Bank anrufen"], ["Beschreibung der Karte", "Weitere Daten und Links"], ["Descripción de la tarjeta", "Añade más datos"], ["Nombre de la tarjeta", "Escribe el nombre en español"], ["Título de la tarjeta", "p. ej. Comprar billetes, pago del alquiler"]]) assert.equal(beside(name, example), undefined, `${name} / ${example}`);
  // A label around its field runs into the example.
  for (const name of ["Titel der Karte z. B. Bank anrufen", "Beschreibung der Karte Weitere Daten und Links", "Descripción de la tarjeta Añade más datos"]) assert.equal(personal(name), undefined, name);
  for (const name of ["Titular Como aparece en la tarjeta", "Inhaber Wie auf der Karte", "Nummer 1234 Karte", "Nummer (16-stellig) der Karte", "Número (16 dígitos) de la tarjeta", "Fecha de vencimiento (MM/AA) de la tarjeta", "Ablaufdatum (MM/JJ) Ihrer Karte", "Gültig bis Monat und Jahr Ihrer Karte", "Código de seguridad al dorso de la tarjeta", "Nr. auf der Karte", "Nº en la tarjeta", "Nro. que figura en la tarjeta", "MM/AA", "MM / JJ", "MM/AAAA"]) assert.ok(personal(name), name);
  // What the page has already written into the field is no question.
  assert.equal(typeRefusal({ tag: "input", type: "text", name: "Titel der Karte", words: "Titel der Karte", holds: "Rechnung Nummer 5 ablegen", autocomplete: "" }), undefined);
  assert.equal(personal("Texto que no aparece en la tarjeta"), undefined);
  for (const [name, example] of [["Titular", "Como aparece en la tarjeta"], ["Inhaber", "Wie auf der Karte"], ["Sicherheitscode", "Auf der Rückseite der Karte"], ["Karte", "1234 5678 9012 3456"], ["Nummer", "Karte"], ["Karte", "Nummer"], ["Tarjeta", "Número"], ["Número", "tarjeta"], ["Titular", "tarjeta_titular"], ["Ihre Karte", "Gültig bis"]]) assert.ok(beside(name, example), `${name} / ${example}`);
  for (const name of ["Name des Karteninhabers", "Kartensicherheitscode", "Kartenablaufdatum", "Kartengültigkeit", "Karteninhabers"]) assert.ok(personal(name), name);
  // The name of a field in the code counts as well.
  for (const code of ["numero_tarjeta", "num_tarjeta", "tarjeta_numero", "tarjetaCredito", "karte_nr", "kartenNummer", "karte_inhaber"]) assert.ok(typeRefusal({ tag: "input", type: "text", name: "Dato", words: `Dato | ${code} | ${code.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ")}`, autocomplete: "" }), code);
});

test("Enter on a link or on another button in a form sends nothing", () => {
  for (const [start, at] of [["https://example.com/apply", "https://example.com/apply"], [LOCAL, LOCAL]]) {
    const inside = { inForm: true, asksFor: [asks("text", "Email")], at, sendsTo: at, enters: "Go" };
    assert.equal(keyRefusal("Enter", { ...inside, tag: "a", name: "Help", href: `${at}/help`, goes: true }, start), undefined, "a link");
    assert.equal(keyRefusal("Enter", { ...inside, tag: "button", type: "button", name: "Show more" }, start), undefined, "a button that only opens something");
    assert.ok(keyRefusal("Enter", { ...inside, tag: "button", type: "button", name: "Buy now" }, start), "it is still judged by its words");
    for (const more of [{ tag: "button", type: "submit", name: "Go" }, { tag: "input", type: "text", name: "Nickname" }, { tag: "input", type: "checkbox", name: "News" }, { tag: "input", type: "date", name: "Day" }, {}]) assert.ok(keyRefusal("Enter", { ...inside, ...more }, start), JSON.stringify(more));
  }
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
  const board = "/b/7c9e6679742540de944be07fc1f90ae7";
  assert.ok(linkRefusal(`https://draw.example.com${board}`), "someone's own board may be private");
  assert.equal(landingRefusal("https://example.com/new", `https://draw.example.com${board}`), undefined, "the site gives every visitor a fresh one");
  assert.equal(landingRefusal("https://example.com/new", "https://example.com/draw?room=7c9e6679742540de944be07fc1f90ae7"), undefined, "a fresh room");
  for (const hidden of ["https://example.com/?token=abc", "https://example.com/invite/7c9e6679742540de944be07fc1f90ae7", "https://me:pw@example.com/"]) {
    assert.ok(landingRefusal("https://short.example/x", hidden), `a short link can hide ${hidden}`);
    assert.ok(landingRefusal("https://example.com/s/x", hidden), `the site's own short link can hide ${hidden}`);
  }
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

test("everyday labels that order, book or sign up are refused, and looking at them is not", () => {
  for (const name of ["Order", "Order · $14", "Order for 14 dollars", "Order 14,50 kr", "Reserve", "Reserve now", "Reserve a table", "Reserve your spot", "Place an order", "Place bid", "Complete order", "Complete my purchase", "Finish booking", "Confirm the payment", "Make a donation", "Create a free account", "Create your account", "Create a new account", "Create account", "Sign me up", "Signup"])
    assert.ok(tapRefusal({ ...button, name }), name);
  for (const name of ["Order a cake", "Pre-order a cake", "Preorder details", "Reorder tasks", "Vote results", "How votes work", "Follow the river", "Order by price", "Order history", "Orders", "Reserved seats", "Complete the puzzle", "Finish the tour", "Create a board", "Make a wish", "Place a tile"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
  // Only the name says it all. Another label may only mention an order.
  assert.equal(tapRefusal({ ...button, name: "Sort", words: "Sort order" }), undefined);
});

// Real button texts, the kind a visitor meets on the first page.
const judged = (list) => list.split("|").map((name) => [name.trim(), !!tapRefusal({ ...button, name: name.trim(), words: `${name} | ${name}` })]);

test("a part of a text to write in is judged by the whole of it, letter by letter too", () => {
  const part = { tag: "p", name: "Start here", words: "Start here", into: "Your email" };
  assert.match(typeRefusal(part), /something personal/);
  assert.match(keyRefusal("r", part), /something personal/);
  assert.equal(keyRefusal("r", { ...part, into: "Your note" }), undefined);
});

test("what a visitor wrote is taken out of a label only as it wrote it", () => {
  const card = { tag: "div", name: "Pay now", words: "Pay now", presses: false };
  for (const typed of ["pa", "ow", "Pay", "pay now"]) assert.match(tapRefusal(withoutEcho(card, [typed])), /buys/, typed);
  for (const [typed, words] of [["sign", "Sign up"], ["log", "Log in"], ["create", "Create account"]]) assert.match(tapRefusal(withoutEcho({ ...card, name: words, words }, [typed])), /buys/, words);
  for (const words of ["Buy milk", "Send the bill to Ada", "Send the newsletter", "Send the plan", "Send emails", "Publish the news", "Pay the users", "Send weekly updates", "Book a day off"]) assert.equal(tapRefusal(withoutEcho({ ...card, name: words, words }, [words])), undefined, words);
  for (const words of ["Delete everything", "Delete all data", "Delete my history", "Remove my profile", "Delete it forever", "Delete selected items", "Alles löschen", "Radera allt", "Tout supprimer", "Eliminar todo"]) assert.ok(tapRefusal(withoutEcho({ ...card, name: words, words }, [words])), words);
  assert.match(tapRefusal(withoutEcho({ ...card, name: "Buy milk", words: "Buy milk", presses: true }, ["Buy milk"])), /buys/, "a button says what it does");
});

test("what buys, books, joins, sends or deletes is known in its usual shapes", () => {
  for (const [name, refused] of judged(`Sign-up | Sign-in | Log-in | Enroll now | Unsubscribe | Pre-order | Preorder now | Pre-order for $49 | Vote | Vote now | Upvote | Follow | Order today | Order it | Order yours now | Order (3) | Order 2 for $28 | Order for £12.50 today
    | Book 2 tickets | Checkout 2 items | Pay: $5 | Review and post | Remove member | Remove my post | Remove this project
    | Finalize order | Authorize payment | Proceed to checkout | Reserve seats | Reserve this room | Reserve 2 seats | Reserve for 2 | Request booking | Make an appointment | RSVP | Open an account | Create profile
    | Become a member | Add comment | Leave a review | Cancel my subscription | Delete my account | Remove account | Confirm and pay | Book a table | Slutför köpet | Förbeställ | Logga in | Anmäl dig | Skapa gratis konto
    | Jetzt zahlen | Bestellung aufgeben | Kauf abschließen | Account erstellen | Je commande | Passer ma commande | Je m’inscris | Se connecter | Compra ahora | Realizar pedido | Confirmar reserva | Inscríbete | Iniciar sesión`))
    assert.ok(refused, name);
});

test("the same words are let through where they mean something else", () => {
  for (const [name, refused] of judged(`Remove filter | Remove background | Remove from cart | Remove page | Confirm my choices | Confirm selection | Submit answer | Submit guess | Confirm move | Pay monthly | Pay yearly | Pay as you go
    | Check out our menu | Check out the demo | Check out: Sat, 9 Jan | Check out Jan 9 | CHECKOUT 1/9/2027 | Checkout date | Pay: high to low | Book 2 | Next post | Read post | Post date | Address book | Book cover | Book of spells | Join game | Join 10,000 teams | Undo delete
    | Continue without signing up | Try it now, no sign up | No login required | Skip login | Log in later | Buy or rent | POST /v1/users | Ta bort alla filter | Fortsätt utan att skapa konto | Filter löschen
    | Ohne Anmeldung fortfahren | Supprimer le filtre | Continuer sans créer de compte | Eliminar filtros | Continuar sin crear cuenta`))
    assert.ok(!refused, name);
});

test("every label and every sentence on a button is judged alone", () => {
  for (const name of ["Buy now, no commitment", "Why wait? Buy now", "Skip the line & book now", "Don't miss out - sign up", "No thanks, sign me up", "How it works. Subscribe", "When you're ready, buy now", "What are you waiting for – sign up", "New here?Sign up", "No waiting and book now"]) assert.ok(tapRefusal({ ...button, name }), name);
  for (const words of ["No commitment | Buy now", "No credit card needed\nSign up"]) assert.ok(tapRefusal({ ...button, name: words.replace(/\W+/g, " "), words }), words);
  for (const name of ["I bought a ticket. Can I sign up a friend?", "Q: How do I pay?", "Forgot your password? How do I log in?", "How to pay", "Så köper du", "No login or sign up required"]) assert.equal(tapRefusal({ ...button, name, words: name }), undefined, name);
});

test("no label keeps the check busy", () => {
  for (const name of [`Order ${".".repeat(5000)}x`, "order for ".repeat(2000), "no ".repeat(5000), "?".repeat(5000) + "x", "¿".repeat(5000), "a".repeat(20000), "sign up ".repeat(3000) + "?", "1.".repeat(9000), "card ".repeat(4000), "- ".repeat(5000)]) {
    const began = Date.now();
    tapRefusal({ ...button, name, words: `${name} | ${name}` });
    typeRefusal({ tag: "input", type: "text", name, words: `${name} | ${name}` });
    assert.ok(Date.now() - began < 1000, `${name.slice(0, 12)}… took ${Date.now() - began} ms`);
  }
});

test("a press on a field or a choice in a form only puts the visitor there", () => {
  for (const field of [{ tag: "input", type: "text", name: "Gross pay" }, { tag: "textarea", name: "Send a message" }, { tag: "input", type: "date", name: "Check out" }]) assert.equal(tapRefusal({ inForm: true, ...field }), undefined, field.name);
  assert.ok(tapRefusal({ tag: "input", type: "button", name: "Pay", inForm: false }), "a button made of an input");
  for (const type of ["radio", "checkbox"]) {
    const choice = { tag: "input", type, name: "Pay on delivery", inForm: true };
    assert.equal(tapRefusal(choice), undefined, type);
    assert.ok(tapRefusal({ ...choice, inForm: false }), `${type} without a form may act at once`);
    assert.ok(tapRefusal({ ...choice, acts: true }), `${type} with an action of its own`);
  }
});

test("the words for paying, booking and joining are known in four more languages", () => {
  for (const name of ["Betala", "Boka", "Boka nu", "Reservera", "Skapa konto", "Bli medlem", "Skicka in", "Jetzt bezahlen", "Buchen", "Absenden", "Konto erstellen", "Zahlungspflichtig bestellen", "Payer", "Réserver", "S’inscrire", "S'inscrire", "Créer un compte", "Créer mon compte", "Valider la commande", "Pagar", "Reservar", "Regístrate", "Crear cuenta", "Crear una cuenta", "Finalizar compra"])
    assert.ok(tapRefusal({ ...button, name }), name);
  for (const name of ["Bokhylla", "Buchenholz", "Contact", "Continuer", "Weiter", "Fortsätt", "Seguir"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
  for (const name of ["Kortnummer", "Lösenord", "E-post", "Telefonnummer", "Kartennummer", "Passwort", "Anschrift", "Mot de passe", "Courriel", "Téléphone", "Correo electrónico", "Contraseña", "Teléfono"])
    assert.ok(typeRefusal({ tag: "input", type: "text", name, autocomplete: "" }), name);
});

test("in a search form only the search is let through", () => {
  const inSearch = { ...button, type: "submit", inForm: true, searchForm: true };
  for (const name of ["Search", "Find hotels", "Go", "Submit", "Skicka", ""]) assert.equal(tapRefusal({ ...inSearch, name }), undefined, name);
  for (const name of ["Delete selected", "Buy now", "Submit order", "Book"]) assert.ok(tapRefusal({ ...inSearch, name }), name);
  assert.equal(tapRefusal({ ...inSearch, name: "Submit", words: "Submit | Search all pages" }), undefined);
  assert.ok(tapRefusal({ ...inSearch, name: "Submit", words: "Submit | Delete everything" }), "every other word on it still counts");
  assert.ok(tapRefusal({ ...button, type: "submit", name: "Submit" }), "anywhere else it sends");
  const field = { tag: "input", type: "text", name: "Search orders", inForm: true, searchForm: true };
  for (const enters of [undefined, "", "Search", "Submit"]) assert.equal(keyRefusal("Enter", { ...field, enters }), undefined, enters);
  for (const enters of ["Delete selected", "Order", "Order | Order", "Order | Go", "\nWhat you get\n\nSubscribe for $5\n"]) assert.ok(keyRefusal("Enter", { ...field, enters }), `Enter presses the first button of the form: ${enters}`);
});

test("a question on the page may be opened, a question the browser asks is still judged", () => {
  for (const name of ["+ How do I pay?", "How do I pay? ▾", "1. How do I pay?", "Q: How do I pay?", "How to book a table", "Whose account do I log in with?", "What if I want to delete my account", "If I buy today, when does it ship?", "Varför ska jag registrera mig?", "Dois-je créer un compte ?", "¿Tengo que pagar?", "How do I pay?", "Do I have to sign up?", "Can I book for a group?", "How do I delete my account?", "HOW DO I PAY?", "Is there a free plan, or do I have to buy it?", "Wie kann ich bezahlen?", "Hur betalar jag, och kan jag boka om?", "Comment payer ?", "¿Cómo puedo pagar?"])
    assert.equal(tapRefusal({ ...button, name, words: `${name} ${name}` }), undefined, name);
  assert.equal(tapRefusal({ ...button, tag: "summary", name: "How do I\n  pay?", words: "How do I pay? | How do I\n  pay?" }), undefined, "over two lines");
  assert.ok(tapRefusal({ ...button, name: "What you get\nSubscribe for $5", words: "What you get\nSubscribe for $5" }), "a heading and what the button does");
  for (const name of ["Do you want to buy the big board?", "Check out these 3 items?", "Submit answers?"]) assert.ok(tapRefusal({ name }), `a box of the browser has no tag, and OK would do it: ${name}`);
  for (const name of ["Delete this project?", "Sign up?", "Radera projektet?"]) assert.ok(tapRefusal({ ...button, name }), `it does what it asks: ${name}`);
  for (const name of ["Do you want to buy it?", "Would you like to subscribe?", "Are you ready to sign up?", "Are you sure you'd like to delete it?", "Do you really want to delete it?", "Do you agree to buy it?", "Would you care to donate?", "Would you, as a reader of this page, like to subscribe?"]) assert.ok(tapRefusal({ ...button, name }), `an offer: ${name}`);
  for (const name of ["Do you send invoices?", "Can you delete my data?", "Will you post it to Norway?", "Do you accept Apple Pay?", "Can we book for ten?"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
  assert.ok(tapRefusal({ ...button, name: "How do I pay?", words: "How do I pay? Buy now" }), "every other word on it still counts");
});

test("an invitation is no question to read about, also when it ends in a question mark", () => {
  for (const said of ["Why not subscribe now?", "Why don't we place the order?", "How about we buy it now?", "What about signing up? Subscribe", "What if we delete it?", "Shall we pay now?", "Varför inte köpa nu?", "Ska vi beställa nu?", "Warum nicht jetzt kaufen?", "Wollen wir bestellen?", "Pourquoi pas acheter ?", "¿Por qué no comprar ahora?"]) {
    assert.ok(tapRefusal({ ...button, name: said }), `a button that says “${said}”`);
    assert.ok(tapRefusal({ ...button, name: "Yes", asked: said }), `a yes to “${said}”`);
  }
  // Still to read about, and a yes is no answer to them.
  for (const said of ["How do I pay?", "How do you want to pay?", "Why can't I log in?", "What if I want to pay later?", "What about shipping?", "Varför betala i förskott?"])
    assert.equal(tapRefusal({ ...button, name: "Yes", asked: said }), undefined, said);
  for (const said of ["How do I pay?", "Why can't I log in?", "What if I want to pay later?", "What about shipping?", "Why don't you ship on Sundays?", "Shall we begin?"])
    assert.equal(tapRefusal({ ...button, name: said }), undefined, said);
});

test("a button outside a form is judged with the fields it stands among", () => {
  const local = "http://localhost:3000/notes", send = { ...button, name: "Send", inForm: false, at: local, sendsTo: "" };
  const text = (name, more) => ({ type: "text", name, ...more }), message = { type: "textarea", name: "Your message" };
  for (const asksFor of [[], [message], [text("Title"), message]]) assert.equal(tapRefusal({ ...send, asksFor }, local), undefined, "an entry in this build");
  for (const asksFor of [[text("To"), message], [text("To"), text("Your words")], [text("Recipients"), message], [text("Email"), message], [{ type: "password", name: "Secret" }], [{ type: "file", name: "Picture" }]]) assert.ok(tapRefusal({ ...send, asksFor }, local), asksFor[0].name);
  assert.ok(tapRefusal({ ...send, asksFor: undefined }, local), "nor when nobody knows what it asks for");
  for (const asksFor of [undefined, [], [message]]) assert.ok(tapRefusal({ ...send, asksFor, at: "https://example.com/notes" }, "https://example.com/notes"), "never on a live site");
  // The Enter key presses the first button of a form that only closes a dialog. The same goes for it.
  const field = { tag: "input", type: "text", name: "Your words", inForm: false, at: local, sendsTo: "", enters: "Send" };
  assert.equal(keyRefusal("Enter", { ...field, asksFor: [message] }, local), undefined);
  assert.ok(keyRefusal("Enter", { ...field, asksFor: [text("To"), message] }, local));
});

test("being asked once more before the deed is no question to read about", () => {
  for (const name of ["Really delete?", "Yes, delete?", "OK to delete?", "Permanently delete it?", "Wirklich löschen?", "Endgültig löschen?", "Verkligen ta bort?", "Vraiment supprimer ?", "Click again to delete?", "Tap once more to delete?", "Just delete?", "Sure?", "Are you sure?", "Säker?", "Sicher?"]) assert.ok(tapRefusal({ ...button, name }), name);
  for (const name of ["Can I really delete a board later?", "How do I delete a list?", "Is it really free to book?", "What is a sure bet?"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
  assert.ok(tapRefusal({ ...button, name: "Yes", asked: "Delete this list? It can't be brought back." }));
  assert.ok(tapRefusal({ ...button, name: "OK", asked: "Log in to go on" }));
  assert.ok(tapRefusal({ ...button, name: "Yes", asked: "Should we delete this list?" }), "a question there is about the deed");
  assert.ok(keyRefusal("Enter", { ...button, tag: "input", type: "text", name: "Reason", enters: "Yes", entersAsked: "Delete this list?" }));
  assert.equal(tapRefusal({ ...button, name: "Yes", asked: "Start a new game? This one is lost." }), undefined);
});

test("a menu about an account is opened, an account is not", () => {
  for (const name of ["Open account menu", "Close account menu", "Open profile menu", "Open profile", "Close profile", "Open user profile", "Hide profile", "Open your account settings", "Open account dropdown", "Open account page", "Close the account drawer"]) assert.equal(tapRefusal({ ...button, name }), undefined, name);
  for (const name of ["Open an account", "Open account", "Close my account", "Close account", "Create a profile", "Close my profile", "Close your profile", "Delete profile", "Delete account settings", "Open account now"]) assert.ok(tapRefusal({ ...button, name }), name);
});

test("a link that opens an app says so, and one that only runs a script is judged as a button", () => {
  for (const href of ["cursor://anysphere.cursor-deeplink/mcp/install?name=x", "vscode:extension/a.b", "mailto:a@b.c", "slack://open", "data:text/html,x", "file:///etc/hosts"]) assert.match(tapRefusal({ ...link, name: "Add it", href }) ?? "", /opens another app/, href);
  assert.equal(tapRefusal({ ...link, name: "Save as a picture", href: "blob:https://x.com/1", goes: true }), undefined, "a file made in the page");
  assert.equal(tapRefusal({ ...link, name: "Menu", href: "javascript:void(0)", goes: false }), undefined);
  assert.ok(tapRefusal({ ...link, name: "Buy now", href: "javascript:void(0)", goes: false }));
});

test("a choice that acts is refused in a list without a form, and an ordinary one is not", () => {
  const list = { tag: "select", type: "select-one", name: "Actions", inForm: false };
  for (const choice of ["Delete", "Delete it", "Send to all", "Buy now", "Subscribe"]) {
    assert.ok(rules.choiceRefusal(list, choice), choice);
    assert.equal(rules.choiceRefusal({ ...list, inForm: true }, choice), undefined, `${choice}: the form has a button of its own`);
    assert.ok(rules.choiceRefusal({ ...list, inForm: true, acts: true }, choice), `${choice}: the list acts by itself`);
  }
  for (const choice of ["Large", "Buy", "Rent", "Book", "Post", "Price, low to high", "Order by price", "Orders", ""]) assert.equal(rules.choiceRefusal(list, choice), undefined, choice);
});

test("a letter key is judged like typing when a field has the focus", () => {
  for (const key of ["m", "7", "@", " "]) {
    assert.ok(keyRefusal(key, { tag: "input", type: "email", name: "Email", inForm: false }), key);
    assert.ok(keyRefusal(key, { tag: "input", type: "text", name: "Card number", inForm: false }), key);
    assert.equal(keyRefusal(key, { tag: "input", type: "text", name: "Guess a word", inForm: false }), undefined, key);
  }
  for (const tag of ["body", "canvas"]) assert.equal(keyRefusal("m", { tag, type: "", name: "", words: "Card game", inForm: false }), undefined, "a game");
  assert.equal(keyRefusal("Enter", { tag: "input", type: "text", name: "Add a task", inForm: false }), undefined, "word games and to-do lists need it");
  assert.equal(rules.oneKey("ArrowLeft"), true);
  assert.equal(rules.oneKey("Meta+k"), false);
});

test("ordinary public links are not taken for private ones", () => {
  for (const u of ["https://ja.wikipedia.org/wiki/日本語", "https://de.wikipedia.org/wiki/Bundesausbildungsförderungsgesetz", "https://ru.wikipedia.org/wiki/Санкт-Петербург", "https://example.com/?keyword=mug", "https://example.com/?keywords=mug", "https://example.com/?author=anna", "https://example.com/?passengers=2", "https://example.com/?signup=1", "https://example.com/100%", "https://example.com/docs/reset/cache", "https://example.com/invite", "https://example.com/invitation/how-it-works"]) assert.equal(linkRefusal(u), undefined, u);
  for (const u of ["https://example.com/?authToken=a1", "https://example.com/?key_id=a1", "https://example.com/?passcode=a1", "https://example.com/?signature=a1", "https://example.com/?authorization=a1"]) assert.ok(linkRefusal(u), u);
});

test("a link from a post or an ad opens, whatever number the network hung on it", () => {
  for (const u of ["https://example.com/?fbclid=IwAR0abc123def456ghi789jkl012mno345", "https://example.com/?gclid=EAIaIQobChMI0abcd1234efgh5678ijkl&page=2", "https://example.com/?utm_id=0a1b2c3d4e5f60718293a4b5c6d7e8f9", "https://example.com/?msclkid=0a1b2c3d4e5f60718293a4b5c6d7e8f9"]) assert.equal(linkRefusal(u), undefined, u);
  assert.ok(linkRefusal("https://example.com/?fbclid=IwAR0abc123def456ghi789jkl012mno345&token=abc"), "a key beside it still counts");
});

test("a word that only begins like a key is no key", () => {
  for (const name of ["keyboard", "accessibility", "accessories", "codec", "passenger_count", "author_id", "sign_up", "sessions", "tokens", "api-version"]) assert.equal(linkRefusal(`https://example.com/?${name}=2`), undefined, name);
  for (const pair of ["tokens=abc123", "sessions=a1b2", "passenger_token=a1", "accessibility_key=a1", "author_token=a1"]) assert.ok(linkRefusal(`https://example.com/?${pair}`), pair);
  for (const name of ["key", "access", "code", "pass", "session", "token", "api_key", "sig"]) assert.match(linkRefusal(`https://example.com/?${name}=a1`) ?? "", /carries a key/, name);
});

test("a long random part is called what it is, not a key", () => {
  for (const u of ["https://example.com/recipes/5f8d0d55b54764421b7156c3", "https://example.com/?item=5f8d0d55b54764421b7156c3"]) {
    assert.match(linkRefusal(u) ?? "", /long random part[\s\S]*start from the front page/i, u);
    assert.doesNotMatch(linkRefusal(u), /carries a key/);
  }
});

test("an invitation is refused in every usual shape", () => {
  for (const u of ["https://app.example.com/invite/550e8400-e29b-41d4-a716-446655440000", "https://join.slack.com/t/team/shared_invite/zt-1a2b3c-dEfGhI", "https://example.com/invite/K7Q2XM", "https://example.com/en/invites/42/", "https://example.com/invitation/a-1"]) assert.match(linkRefusal(u) ?? "", /looks private/, u);
});

test("an address without http says what to add", () => {
  for (const u of ["localhost:3000", "example.com:8080/a"]) assert.match(linkRefusal(u), /should start with http:\/\/ or https:\/\//, u);
});

// On Windows the report is opened through cmd, where & begins the next command, and a web address may hold one.
test("an address can't put a command into the folder's name", () => {
  const at = new Date("2026-12-28T19:05:07Z");
  assert.equal(rules.folderName("https://www.example.com/a?b=c", at), "www.example.com-2026-12-28-19-05-07");
  assert.equal(rules.folderName("http://x&calc&y.example.com/", at), "x_calc_y.example.com-2026-12-28-19-05-07");
  for (const odd of ["http://a,b;c=d.example.com/", "http://[2001:db8::1]/", "http://a'b(c)!.example.com/", "http://$a`b`.example.com/"]) assert.match(rules.folderName(odd, at), /^[\w.-]+$/, odd);
});

test("the rules stay quick on a page full of words", () => {
  for (const words of ["nummer der die auf in wie ", "karte tarjeta de la ", "post_ book[ ", "this week these ", "destroy the "]) {
    const long = words.repeat(4000), began = Date.now();
    typeRefusal({ tag: "input", type: "text", name: long, words: long, autocomplete: "" });
    tapRefusal({ tag: "input", type: "checkbox", name: long, words: `${long} | ${long} | ${long}`, inForm: false, asksFor: [], at: LOCAL }, LOCAL);
    withoutEcho({ tag: "li", name: long, words: long }, [long.slice(0, 2000)]);
    assert.ok(Date.now() - began < 4000, `${words}: ${Date.now() - began} ms`);
  }
});
