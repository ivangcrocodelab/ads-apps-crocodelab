import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setImmediate } from "node:timers";
import vm from "node:vm";
const source = readFileSync(
  "extensions/partner-ads/assets/partner-ads.js",
  "utf8",
);
class Element {
  isConnected = true;
  children = [];
  events = {};
  hidden = true;
  textContent = "";
  parent = null;
  constructor(kind) {
    this.kind = kind;
  }
  append(...items) {
    for (const item of items) {
      if (item.kind === "fragment") this.append(...item.children);
      else {
        item.parent = this;
        this.children.push(item);
      }
    }
  }
  replaceChildren(...items) {
    this.children = [];
    this.append(...items);
  }
  addEventListener(name, callback) {
    this.events[name] = callback;
  }
  remove() {
    this.parent.children = this.parent.children.filter(
      (child) => child !== this,
    );
  }
}
test("theme editor explains placement without impressions or click links", async () => {
  for (const consent of [true, false]) {
    const { root, calls } = await run({ designMode: true, consent });
    assert.equal(calls, 0);
    assert.equal(root.hidden, false);
    assert.equal(root.children.length, 1);
    assert.match(root.children[0].textContent, /Editor preview only/);
  }
});

async function run({
  designMode = false,
  consent = true,
  cards = [],
  fail = false,
  automated = false,
  passwordProtected = false,
  lifetime = 300000,
  fetchImpl,
} = {}) {
  let now = Date.now();
  const serverTime = now;
  const timers = new Map();
  const root = new Element("div");
  root.dataset = { proxyPath: "/apps/partner-ads" };
  let calls = 0;
  const requests = [];
  const events = {};
  const privacy = {
    marketingAllowed: () => consent,
    analyticsProcessingAllowed: () => consent,
  };
  vm.runInNewContext(source, {
    window: { Shopify: { customerPrivacy: privacy, designMode } },
    navigator: { webdriver: automated },
    document: {
      readyState: "complete",
      querySelectorAll: () => [root],
      createElement: (kind) => new Element(kind),
      createDocumentFragment: () => new Element("fragment"),
      addEventListener: (name, callback) => {
        events[name] = callback;
      },
    },
    fetch: (_url, options) => {
      calls++;
      requests.push({ url: _url, options });
      if (fetchImpl) return fetchImpl(_url, options);
      if (fail) throw new Error("offline");
      if (passwordProtected && options.credentials !== "same-origin")
        return {
          ok: true,
          json: async () => {
            throw new SyntaxError("Storefront password page is not JSON");
          },
        };
      return {
        ok: true,
        json: async () => ({
          cards: cards.map((card) => ({
            expiresAt: serverTime + lifetime,
            ...card,
          })),
          serverTime,
        }),
      };
    },
    console: { warn: () => {} },
    URL,
    AbortController,
    WeakMap,
    Date: { now: () => now },
    setTimeout: (callback, delay) => {
      const id = {};
      timers.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  await new Promise((resolve) => setImmediate(resolve));
  return {
    root,
    calls,
    requests,
    events,
    timers,
    advance: (ms, fireTimers = true) => {
      now += ms;
      if (fireTimers)
        for (const [id, timer] of timers) {
          if (timer.at <= now) {
            timers.delete(id);
            timer.callback();
          }
        }
    },
    revoke: () => {
      consent = false;
      events.visitorConsentCollected();
    },
  };
}
test("empty offers and network failures render no frame", async () => {
  for (const options of [{ cards: [] }, { fail: true }]) {
    const { root } = await run(options);
    assert.equal(root.hidden, true);
    assert.equal(root.children.length, 0);
  }
});
const offer = {
  title: "Product",
  seller: "Shop",
  token: "signed",
  imageUrl: "https://cdn.shopify.com/image.png",
  productUrl: "https://partner.example/products/product",
};
  test("all native navigation paths use accounting before the product redirect", async () => {
    const state = await run({ cards: [offer] });
    const link = state.root.children[0].children[0];
    for (const event of [
      { type: "click", button: 0 },
      { type: "click", button: 0, ctrlKey: true },
      { type: "click", button: 0, metaKey: true },
      { type: "click", button: 0, detail: 0 },
      { type: "auxclick", button: 1 },
      { type: "contextmenu", button: 2 },
    ]) {
      link.events[event.type]({
        ...event,
        isTrusted: true,
        preventDefault: () => assert.fail("Navigation must remain native"),
      });
      assert.equal(link.href, "/apps/partner-ads/click?token=signed&gesture=1&consent=1");
    }
    assert.equal(state.requests.length, 1);
  });

test("context menu, cancelled and synthetic clicks never send accounting requests", async () => {
  const state = await run({ cards: [offer] });
  const link = state.root.children[0].children[0];
  for (const event of [
    { type: "contextmenu", button: 2 },
    { type: "auxclick", button: 2 },
    { type: "click", button: 0, defaultPrevented: true },
    { type: "click", button: 0, isTrusted: false },
  ]) {
    link.events[event.type]({ isTrusted: true, preventDefault() {}, ...event });
  }
  assert.equal(state.requests.length, 1);
});

test("a detached link cannot track or navigate after consent is revoked", async () => {
  const state = await run({ cards: [offer] });
  const link = state.root.children[0].children[0];
  state.revoke();
  let prevented = false;
  link.events.click({
    isTrusted: true,
    type: "click",
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(state.requests.length, 1);
});
for (const event of ["visitorConsentCollected", "shopify:section:load"]) {
  test(`${event}: aborted old request cannot hide or abort its replacement`, async () => {
    const pending = [];
    const state = await run({
      fetchImpl: (_url, { signal }) =>
        new Promise((resolve, reject) => {
          pending.push({ signal, resolve, reject });
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    state.events[event]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(pending[0].signal.aborted, true);
    assert.equal(pending[1].signal.aborted, false);
    pending[1].resolve({
      ok: true,
      json: async () => ({
        cards: [{ ...offer, expiresAt: Date.now() + 300000 }],
        serverTime: Date.now(),
      }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(state.root.hidden, false);
    assert.equal(state.root.children.length, 1);
    state.revoke();
    assert.equal(state.root.hidden, true);
  });
}
test("offers disappear before expiry and expired responses stay hidden", async () => {
  const state = await run({ cards: [offer] });
  state.advance(285000);
  assert.equal(state.root.hidden, true);
  assert.equal(state.root.children.length, 0);
  assert.equal(
    (await run({ cards: [offer], lifetime: 10000 })).root.hidden,
    true,
  );
});
test("expiry replaces cards and consent revocation cancels further refresh", async () => {
  const state = await run({ cards: [offer] });
  const original = state.root.children[0];
  state.advance(285000);
  assert.equal(state.root.hidden, true);
  assert.equal(state.requests.length, 2);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.root.hidden, false);
  assert.notEqual(state.root.children[0], original);
  state.revoke();
  state.advance(300000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.requests.length, 2);
  assert.equal(state.root.hidden, true);
});
test("expired clicks are blocked even when background timers are suspended", async () => {
  for (const kind of ["click", "auxclick", "contextmenu"]) {
    const state = await run({ cards: [offer] });
    const link = state.root.children[0].children[0];
    state.advance(300001, false);
    let prevented = false;
    link.events[kind]({
      isTrusted: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    assert.equal(state.root.hidden, true);
  }
});
test("returning to a background tab requests replacement cards", async () => {
  const state = await run({ cards: [offer] });
  state.advance(300001, false);
  state.events.visibilitychange();
  assert.equal(state.root.hidden, true);
  assert.equal(state.requests.length, 2);
});
test("privacy refusal and automation do not request ads", async () => {
  for (const options of [{ consent: false }, { automated: true }])
    assert.equal((await run(options)).calls, 0);
});
test("password-protected storefront keeps its session when loading ads", async () => {
  const { root, calls } = await run({
    passwordProtected: true,
    cards: [
      {
        title: "Product",
        seller: "Partner",
        token: "signed",
        imageUrl: "https://cdn.shopify.com/image.png",
        productUrl: "https://partner.myshopify.com/products/example",
      },
    ],
  });
  assert.equal(calls, 1);
  assert.equal(root.hidden, false);
  assert.equal(root.children.length, 1);
});
test("card labels are safe text and revoked consent removes cards", async () => {
  const title = '<img src=x onerror="alert(1)">';
  const state = await run({
    cards: [
      {
        title,
        seller: "Shop A",
        token: "signed",
        imageUrl: "https://cdn.shopify.com/image.png",
        productUrl: "https://a.myshopify.com/products/example",
      },
    ],
  });
  assert.equal(state.root.hidden, false);
  const article = state.root.children[0];
  assert.equal(article.children[0].children[0].children[1].textContent, "Partner Ad");
  assert.equal(article.children[0].children[1].textContent, title);
  assert.equal(
    article.children[0].href,
    "/apps/partner-ads/click?token=signed&gesture=1&consent=1",
  );
  state.revoke();
  assert.equal(state.root.hidden, true);
  assert.equal(state.root.children.length, 0);
});
test("untrusted synthetic clicks are blocked", async () => {
  const state = await run({
    cards: [
      {
        title: "Product",
        seller: "Shop",
        token: "signed",
        imageUrl: "https://cdn.shopify.com/image.png",
        productUrl: "https://a.myshopify.com/products/example",
      },
    ],
  });
  let prevented = false;
  state.root.children[0].children[0].events.click({
    isTrusted: false,
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(state.root.hidden, true);
});

for (const scenario of ["slow success", "timeout", "consent revoked"]) {
  test(`pending ad request: ${scenario}`, async () => {
    let pending;
    const state = await run({
      fetchImpl: (_url, { signal }) =>
        new Promise((resolve, reject) => {
          pending = { signal, resolve };
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    state.advance(8000);
    assert.equal(pending.signal.aborted, false);
    if (scenario === "timeout") state.advance(22000);
    if (scenario === "consent revoked") state.revoke();
    if (scenario === "slow success") {
      pending.resolve({
        ok: true,
        json: async () => ({
          cards: [{ ...offer, expiresAt: Date.now() + 300000 }],
          serverTime: Date.now(),
        }),
      });
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(pending.signal.aborted, scenario !== "slow success");
    assert.equal(state.root.hidden, scenario !== "slow success");
    assert.equal(
      state.root.children.length,
      scenario === "slow success" ? 1 : 0,
    );
  });
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
function unload(state) {
  state.events["shopify:section:unload"]?.({
    target: { matches: () => false, querySelectorAll: () => [state.root] },
  });
  state.root.isConnected = false;
}

test("section unload releases cards and refresh timers immediately", async () => {
  const state = await run({ cards: [offer] });
  assert.equal(state.timers.size, 1);
  unload(state);
  assert.equal(state.timers.size, 0);
  assert.equal(state.root.children.length, 0);
  state.advance(300000);
  await flush();
  assert.equal(state.requests.length, 1);
});

test("section unload aborts in-flight loading and releases its timeout", async () => {
  const state = await run({
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  });
  unload(state);
  assert.equal(state.requests[0].options.signal.aborted, true);
  await flush();
  assert.equal(state.timers.size, 0);
});

test("detached blocks cannot start another refresh without an unload event", async () => {
  const state = await run({ cards: [offer] });
  state.root.isConnected = false;
  state.advance(285000);
  await flush();
  assert.equal(state.requests.length, 1);
  assert.equal(state.timers.size, 0);
  assert.equal(state.root.children.length, 0);
});

test("detachment during response parsing cannot recreate cards or timers", async () => {
  let finish;
  const state = await run({
    fetchImpl: async () => ({
      ok: true,
      json: () => new Promise((resolve) => { finish = resolve; }),
    }),
  });
  state.root.isConnected = false;
  finish({ cards: [{ ...offer, expiresAt: Date.now() + 300000 }], serverTime: Date.now() });
  await flush();
  assert.equal(state.root.children.length, 0);
  assert.equal(state.timers.size, 0);
});

test("repeated section replacement leaves no accumulated timers", async () => {
  const state = await run({ cards: [offer] });
  for (let i = 0; i < 50; i++) {
    unload(state);
    assert.equal(state.timers.size, 0);
    state.root.isConnected = true;
    state.events["shopify:section:load"]();
    await flush();
    assert.equal(state.timers.size, 1);
  }
  unload(state);
  assert.equal(state.timers.size, 0);
});
