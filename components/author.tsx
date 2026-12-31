"use client";

import { useState } from "react";
import { safeAvatar } from "@/lib/connections";
import { authorName, initialColour, kindName, type Author, type Item } from "@/lib/inbox";

export function AuthorAvatar({ author, size = "size-10" }: { author: Author; size?: string }) {
  // Meta's signed CDN links expire (403): the initial then, as when there is no picture.
  const [broken, setBroken] = useState(false);
  const src = broken ? null : safeAvatar(author.avatar_url);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a remote avatar, no Next image loader configured
    <img
      src={src}
      alt=""
      width={40}
      height={40}
      // A list can hold hundreds of authors: only the ones on screen are fetched.
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`${size} shrink-0 rounded-full`}
    />
  ) : (
    // No picture: Facebook and Instagram give none for most commenters. The initial sits on a colour taken from the person, so
    // rows of different people are told apart at a glance and the same person always has the same one.
    <span aria-hidden="true" className={`grid ${size} shrink-0 place-items-center rounded-full font-bold text-white`} style={{ background: initialColour(author) }}>
      {authorName(author).replace(/^@/, "").charAt(0).toUpperCase()}
    </span>
  );
}

export function KindBadge({ kind }: { kind: Item["kind"] }) {
  return (
    <span className="badge tone" data-kind={kind}>
      {kindName[kind]}
    </span>
  );
}
