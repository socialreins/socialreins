import { expect, test } from "vitest";
import { sendTogether, unsure } from "@/lib/send-together";

const tick = () => new Promise((done) => setTimeout(done, 1));

test("sends at most six at a time, started in order, with the answers in the order of the items", async () => {
  let going = 0;
  let most = 0;
  const started: number[] = [];
  const items = Array.from({ length: 20 }, (_, i) => i);
  const answers = await sendTogether(items, async (i) => {
    started.push(i);
    most = Math.max(most, ++going);
    // Later ones answer sooner.
    for (let n = 0; n < 3 - (i % 3); n++) await tick();
    going--;
    return i * 2;
  });
  expect(answers).toEqual(items.map((i) => i * 2));
  expect(started).toEqual(items);
  expect(most).toBe(6);
});

test("one at a time keeps the order", async () => {
  const log: string[] = [];
  await sendTogether(["a", "b", "c"], async (x) => {
    log.push(`${x} out`);
    await tick();
    log.push(`${x} back`);
  }, 1);
  expect(log).toEqual(["a out", "a back", "b out", "b back", "c out", "c back"]);
});

test("a refusal of one item leaves the others going", async () => {
  const answers = await sendTogether([1, 2, 3, 4], async (i) => (i === 2 ? "not_found" : i), 2);
  expect(answers).toEqual([1, "not_found", 3, 4]);
  expect(await sendTogether([1, 2, 3], async () => "not_found", 2)).toEqual(["not_found", "not_found", "not_found"]);
});

test.each(["timeout", "error", "signed_out", "rate_limited"])("%s starts no more; what was on its way still counts", async (why) => {
  const sent: number[] = [];
  const answers = await sendTogether([1, 2, 3, 4, 5], async (i) => {
    sent.push(i);
    if (i === 2) return why;
    await tick();
    return i;
  }, 3);
  expect(answers).toEqual([1, why, 3, null, null]);
  expect(sent).toEqual([1, 2, 3]);
});

test("nothing to send, and which failures leave it open whether brain did it", async () => {
  expect(await sendTogether([], async () => 1)).toEqual([]);
  expect(["timeout", "error", "not_found", null].map(unsure)).toEqual([true, true, false, false]);
});
