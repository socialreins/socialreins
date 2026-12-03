"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Icon } from "@/components/ui";
import { REPLY_ALT_MAX, REPLY_IMAGE_ACCEPT, REPLY_IMAGE_MAX, replyImageSupport, takePictures, uploadProblem, type Picture } from "@/lib/reply-images";
import { uploadFile } from "@/lib/uploads";

// The pictures in a reply box. Each uploads to brain the moment it is picked (the same upload the post
// composer uses), so Send only names links. A picture that did not upload stays on screen with its
// reason; it is never dropped, and the reply does not go out until it is removed or added again.
export function useReplyPictures() {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const files = useRef(new Map<number, File>());
  const aborts = useRef(new Map<number, AbortController>());
  const last = useRef(0);

  const patch = (key: number, to: Partial<Picture>) => setPictures((l) => l.map((p) => (p.key === key ? { ...p, ...to } : p)));

  async function send(key: number) {
    const file = files.current.get(key);
    if (!file) return;
    const controller = new AbortController();
    aborts.current.set(key, controller);
    patch(key, { state: "uploading", error: undefined });
    const r = await uploadFile(file, undefined, controller.signal);
    if (controller.signal.aborted) return;
    aborts.current.delete(key);
    if (typeof r === "object" && "url" in r) patch(key, { state: "ready", url: r.url });
    else patch(key, { state: "failed", error: uploadProblem(r) });
  }

  function add(picked: File[]) {
    const { accepted, problems } = takePictures(picked, pictures.length);
    setProblems(problems);
    const added = accepted.map((file) => {
      const key = ++last.current;
      files.current.set(key, file);
      return { key, name: file.name, file, preview: URL.createObjectURL(file), state: "uploading", alt: "" } satisfies Picture;
    });
    if (!added.length) return;
    setPictures((l) => [...l, ...added]);
    added.forEach((p) => void send(p.key));
  }

  function remove(key: number) {
    aborts.current.get(key)?.abort();
    aborts.current.delete(key);
    files.current.delete(key);
    const gone = pictures.find((p) => p.key === key);
    if (gone) URL.revokeObjectURL(gone.preview);
    setPictures((l) => l.filter((p) => p.key !== key));
    setProblems([]);
  }

  // The reply went out or was handed to a Pending row: the box starts empty. The previews live on in the row.
  const clear = () => {
    setPictures([]);
    setProblems([]);
  };
  // A not sent reply taken back into the box: only pictures that had uploaded ever reach a send. With `stale`
  // (brain no longer has one of them, and does not say which) each is marked to upload again from its file.
  const restore = (list: Picture[], stale = false) => {
    list.forEach((p) => p.file && files.current.set(p.key, p.file));
    setPictures(stale ? list.map((p) => ({ ...p, state: "failed", url: undefined, error: STALE })) : list);
    setProblems([]);
  };

  // What the box still holds when it goes away: its previews and uploads end with it. A reply handed on
  // (`clear`) leaves the box empty, so the row that took the pictures keeps its previews.
  const held = useRef(pictures);
  useEffect(() => {
    held.current = pictures;
  });
  useEffect(() => {
    const pending = aborts.current;
    return () => {
      pending.forEach((c) => c.abort());
      held.current.forEach((p) => URL.revokeObjectURL(p.preview));
    };
  }, []);

  return { pictures, problems, add, remove, retry: send, setAlt: (key: number, alt: string) => patch(key, { alt }), clear, restore };
}

// Brain answered `image_gone`: an upload it no longer holds. It does not say which one.
export const STALE = "Not stored any more. Try again uploads it again.";

export type ReplyPictures = ReturnType<typeof useReplyPictures>;

// Hidden unless the network takes pictures on a reply (`replyImageSupport`).
export function ReplyImages({ pictures: r, platform, dm, describedBy }: { pictures: ReplyPictures; platform: string | undefined; dm: boolean; describedBy: string }) {
  const support = replyImageSupport(platform, dm);
  const input = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState("");
  if (!support.supported) return null;
  const full = r.pictures.length >= REPLY_IMAGE_MAX;
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    // The same file can be picked again after it was removed.
    e.target.value = "";
    if (picked.length) r.add(picked);
  };
  return (
    <div className="grid gap-2" data-reply-images>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} id="reply-images-input" type="file" accept={REPLY_IMAGE_ACCEPT} multiple tabIndex={-1} aria-hidden="true" className="hidden" onChange={onPick} />
        <button ref={addButton} type="button" className="btn btn-secondary btn-sm" disabled={full} aria-describedby={`${describedBy} reply-images-hint`} onClick={() => input.current?.click()}>
          <Icon name="image" className="size-4" />
          Add image
        </button>
        <p id="reply-images-hint" className="hint">
          {full ? `${REPLY_IMAGE_MAX} of ${REPLY_IMAGE_MAX} images added.` : support.hint}
        </p>
      </div>
      {r.problems.length > 0 && (
        <ul role="alert" className="waitlist-error grid gap-1">
          {r.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {r.pictures.length > 0 && (
        <ul aria-label="Images on this reply" className="grid gap-2">
          {r.pictures.map((p, n) => (
            <li key={p.key} className="grid grid-cols-[4rem_minmax(0,1fr)] items-start gap-3 rounded-lg border border-ink/10 p-2">
              {/* The picture is described by the alt text field beside it, so the thumbnail adds nothing to read out. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.preview} alt="" className="size-16 rounded-md object-cover" />
              <div className="grid min-w-0 gap-1">
                <p className="flex items-center gap-2 text-sm">
                  <strong className="min-w-0 truncate">
                    Image {n + 1}: {p.name}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-quiet btn-sm ml-auto shrink-0"
                    aria-label={`Remove image ${n + 1}, ${p.name}`}
                    onClick={() => {
                      const next = r.pictures[n + 1] ?? r.pictures[n - 1];
                      r.remove(p.key);
                      setSaid(`Image ${n + 1} removed.`);
                      // Add image is disabled until the list re-renders with room, so focus a thumbnail's alt text
                      // that stays, else Add image (enabled with none left).
                      (next ? document.getElementById(`reply-alt-${next.key}`) : addButton.current)?.focus();
                    }}
                  >
                    <Icon name="close" className="size-4" />
                    Remove
                  </button>
                </p>
                <label htmlFor={`reply-alt-${p.key}`} className="text-xs font-bold text-ink-soft">
                  Alt text for image {n + 1}
                </label>
                <input
                  id={`reply-alt-${p.key}`}
                  className="field py-1.5 text-sm"
                  value={p.alt}
                  maxLength={REPLY_ALT_MAX}
                  placeholder="What the picture shows, for people who cannot see it"
                  onChange={(e) => r.setAlt(p.key, e.target.value)}
                />
                {p.state === "uploading" && (
                  <p role="status" className="text-xs text-ink-soft">
                    Uploading...
                  </p>
                )}
                {p.state === "failed" && (
                  <p role="alert" className="waitlist-error flex flex-wrap items-center gap-2 text-xs">
                    {p.error}
                    <button type="button" className="font-bold underline" onClick={() => r.retry(p.key)}>
                      Try again
                    </button>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
