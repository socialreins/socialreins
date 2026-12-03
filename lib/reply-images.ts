import type { Failure } from "@/lib/auth";
import { storageFullText, uploadRefusal, type StorageFull, type Upload, isStorageFull } from "@/lib/uploads";

// Pictures on a reply. Only Bluesky takes them from SocialReins today: brain's reply path for
// X, Threads, Facebook, Instagram, YouTube and LinkedIn sends text only, so the control is
// hidden there rather than offered and ignored. The limits are brain's and Bluesky's own.
export const REPLY_IMAGE_MAX = 4;
export const REPLY_ALT_MAX = 1000;
export const REPLY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const REPLY_IMAGE_ACCEPT = REPLY_IMAGE_TYPES.join(",");

// Whether a reply on `platform` can carry pictures, and what to tell the person about it.
// `hint` is null where the control is hidden.
export function replyImageSupport(platform: string | undefined, dm: boolean): { supported: boolean; hint: string | null } {
  if (platform !== "bluesky" || dm) return { supported: false, hint: null };
  return {
    supported: true,
    hint: `Up to ${REPLY_IMAGE_MAX} images, JPEG, PNG, WebP or GIF. Bluesky allows 1 MB for each: a larger picture is shrunk to fit, except a GIF, which cannot be. The reply still needs text, up to 300 characters.`,
  };
}

// A picture in the reply box: uploading, ready (its brain link is `url`) or failed (`error` says why).
export type Picture = {
  key: number;
  name: string;
  // An object URL for the thumbnail, made from the file on this device.
  preview: string;
  // The file on this device, to upload again.
  file?: File;
  state: "uploading" | "ready" | "failed";
  url?: string;
  alt: string;
  error?: string;
};

// Which of the files the person picked go in: the ones that fit the room left and are an image type
// Bluesky takes, and a sentence for each left out. Brain checks the bytes again.
export function takePictures<T extends { name: string; type: string }>(files: T[], have: number): { accepted: T[]; problems: string[] } {
  const accepted: T[] = [];
  const problems: string[] = [];
  for (const f of files) {
    if (have + accepted.length >= REPLY_IMAGE_MAX) {
      problems.push(`${f.name} was left out: a reply takes up to ${REPLY_IMAGE_MAX} images.`);
    } else if (!REPLY_IMAGE_TYPES.includes(f.type)) {
      problems.push(`${f.name} was left out: Bluesky takes JPEG, PNG, WebP or GIF images.`);
    } else {
      accepted.push(f);
    }
  }
  return { accepted, problems };
}

// Why the reply cannot go yet, or null. A picture that did not upload is never dropped on the way:
// the person removes it or tries it again, so no reply goes out without what they attached.
export function picturesBlock(pictures: Picture[]): string | null {
  if (pictures.some((p) => p.state === "uploading")) return "An image is still uploading.";
  if (pictures.some((p) => p.state === "failed")) return "An image did not upload. Remove it or add it again before sending.";
  if (pictures.some((p) => p.alt.length > REPLY_ALT_MAX)) return `An alt text is over ${REPLY_ALT_MAX} characters.`;
  return null;
}

// The body's `images`: only what uploaded, in order.
export const replyImages = (pictures: Picture[]) =>
  pictures.flatMap((p) => (p.state === "ready" && p.url ? [{ url: p.url, alt: p.alt.trim() }] : []));

// The sentence under a thumbnail whose upload failed.
export function uploadProblem(r: Failure | StorageFull | Upload): string {
  if (isStorageFull(r)) return `Not uploaded: ${storageFullText(r)}`;
  if (typeof r === "object") return "";
  if (r === "signed_out") return "Not uploaded: you are signed out. Sign in again; your reply is kept.";
  return `Not uploaded: ${uploadRefusal(r) ?? "something went wrong. Try again."}`;
}
