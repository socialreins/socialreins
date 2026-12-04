import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl } from "@/lib/waitlist";
import { createLabel, deleteLabel, labelsOf, setPostLabels, unionLabels, updateLabel } from "@/lib/labels";

afterEach(() => vi.unstubAllGlobals());

describe("labels", () => {
  it("talks to brain's label routes, and sets a post's labels without an edit", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await createLabel({ name: "Spring", color: "red" });
    await updateLabel("l 1", { name: "Summer", color: "blue" });
    await deleteLabel("l1");
    await setPostLabels("p 1", ["l1"]);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map((c) => `${c[1].method} ${c[0].replace(apiUrl, "")}`)).toEqual([
      "POST /v1/labels",
      "PUT /v1/labels/l%201",
      "DELETE /v1/labels/l1",
      "PUT /v1/posts/p%201/labels",
    ]);
    expect(JSON.parse(calls[3]![1].body as string)).toEqual({ label_ids: ["l1"] });
  });

  it("reads none from a brain that sends no labels", () => {
    expect(labelsOf({})).toEqual([]);
    expect(labelsOf({ labels: [{ id: "l1", name: "A", color: "red" }] })).toHaveLength(1);
  });

  it("takes the union of a group's labels, once each, by name", () => {
    const a = { id: "1", name: "B", color: "red" as const };
    const b = { id: "2", name: "A", color: "blue" as const };
    expect(unionLabels([{ labels: [a] }, { labels: [a, b] }, {}]).map((l) => l.id)).toEqual(["2", "1"]);
    expect(unionLabels([])).toEqual([]);
  });
});
