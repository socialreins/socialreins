import { connection } from "next/server";

// The deploy this server runs, for the installed app (components/pwa.tsx): a phone keeps the app open for days, so it asks
// now and then whether a newer version is out. Read at request time, never at build.
export async function GET() {
  await connection();
  return Response.json({ version: process.env.RAILWAY_GIT_COMMIT_SHA ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
