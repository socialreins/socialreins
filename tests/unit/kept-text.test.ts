// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// Each test starts as a freshly loaded page: the last sign-out is also held in the module.
type Lib = typeof import("@/lib/kept-text");
const load = async () => {
  vi.resetModules();
  return (await import("@/lib/kept-text")) as Lib;
};
let lib: Lib;
beforeEach(async () => {
  sessionStorage.clear();
  localStorage.clear();
  vi.useFakeTimers({ now: 1000 });
  lib = await load();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("one person's text is never another's, and theirs is taken away when someone else reads", () => {
  const [ann, bob] = [lib.keptKey("ann", "t1", "post"), lib.keptKey("bob", "t1", "post")];
  lib.writeKept(ann, { body: "Ann's" }, false, 1);
  expect(lib.readKept(lib.keptKey("ann", "t2", "post"))).toBeNull();
  expect(lib.readKept(ann)).toEqual({ value: { body: "Ann's" }, saving: false });
  sessionStorage.setItem("something-else", "1");
  expect(lib.readKept(bob)).toBeNull();
  expect(Object.keys(sessionStorage)).toEqual(["something-else"]);
});

test("a sign-out ends what any tab kept before it, and a form opened before it keeps nothing more", async () => {
  const key = lib.keptKey("ann", "t1", "post");
  lib.writeKept(key, { body: "Before" }, false, 1);
  const copy = { ...sessionStorage };
  vi.setSystemTime(2000);
  lib.dropAllKept();
  expect(sessionStorage.length).toBe(0);
  lib.writeKept(key, { body: "Before, as the page closes" }, false, 1);
  expect(sessionStorage.length).toBe(0);
  // Another tab: its own sessionStorage, and only localStorage to know of the sign-out.
  Object.entries(copy).forEach(([k, v]) => sessionStorage.setItem(k, v as string));
  lib = await load();
  expect(lib.readKept(key)).toBeNull();
  expect(sessionStorage.length).toBe(0);
  // Signed in again: a form opened since works.
  vi.setSystemTime(3000);
  lib.writeKept(key, { body: "After" }, true, 2500);
  expect(lib.readKept(key)).toEqual({ value: { body: "After" }, saving: true });
});

test("another shape, or no shape at all, reads as nothing and is removed", () => {
  const key = lib.keptKey("ann", "t1", "post");
  for (const old of ['{"body":"x"}', '{"shape":0,"at":9000,"value":{"body":"x"}}', '{"shape":1,"at":9000,"value":"x"}', '{"shape":1,"value":{"body":"x"}}']) {
    sessionStorage.setItem(key, old);
    expect(lib.readKept(key), old).toBeNull();
    expect(sessionStorage.getItem(key), old).toBeNull();
  }
});

test("a storage that throws is as good as none", () => {
  const no = () => {
    throw new DOMException("no", "SecurityError");
  };
  vi.stubGlobal("sessionStorage", new Proxy({}, { get: no, ownKeys: no }));
  vi.stubGlobal("localStorage", new Proxy({}, { get: no }));
  const key = lib.keptKey("ann", "t1", "post");
  expect(() => {
    lib.writeKept(key, { body: "x" }, false, 1);
    lib.dropKept(key);
    lib.dropAllKept();
  }).not.toThrow();
  expect(lib.readKept(key)).toBeNull();
  vi.unstubAllGlobals();
});
