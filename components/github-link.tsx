import { cacheLife } from "next/cache";
import { Menu } from "@/components/menu";
import { fetchStars, formatStars, org } from "@/lib/github";

// Star counts refresh four times a day; a failed fetch (GitHub rate limit) retries in minutes instead.
async function getStars() {
  "use cache";
  const stars = await fetchStars();
  if (!stars) cacheLife("minutes");
  else cacheLife({ stale: 300, revalidate: 6 * 3600, expire: 2 * 86400 });
  return stars;
}

const githubMark =
  "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";

// A link to the main repo with the total stars across the org.
export async function GitHubLink({
  label,
  className,
}: {
  label: string;
  className: string;
}) {
  const stars = await getStars();
  const total = stars?.total ?? null;

  return (
    <a href={`${org}/socialreins`} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 whitespace-nowrap ${className}`}>
      {label}
      {total !== null && (
        <span className="border-l border-current/25 pl-2 text-sm">
          <span aria-hidden="true">★ {formatStars(total)}</span>
          <span className="sr-only">, {total === 1 ? "1 star" : `${total} stars`}</span>
        </span>
      )}
    </a>
  );
}

// The header's "GitHub" menu: the repos worth opening, each with its own stars, under the org-wide total.
const repos = [
  { name: "socialreins", title: "SocialReins", about: "The website and the app" },
  { name: "brain", title: "Brain", about: "The API and MCP server" },
];

export async function GitHubMenu({ className }: { className: string }) {
  const stars = await getStars();
  const count = (n: number) => (
    <>
      <span aria-hidden="true">★ {formatStars(n)}</span>
      <span className="sr-only">, {n === 1 ? "1 star" : `${n} stars`}</span>
    </>
  );
  return (
    <Menu
      className={`whitespace-nowrap ${className}`}
      summary={
        <>
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="currentColor">
            <path d={githubMark} />
          </svg>
          {/* The mark alone is the button; the name and the org-wide total are for screen readers. */}
          <span className="sr-only">GitHub</span>
          {stars && (
            <span className="sr-only">
              , {stars.total === 1 ? "1 star" : `${stars.total} stars`}
            </span>
          )}
        </>
      }
    >
      {repos.map((r) => (
        <li key={r.name}>
          <a href={`${org}/${r.name}`} target="_blank" rel="noopener noreferrer" className="flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 hover:bg-ink/5">
            <span className="grid">
              <span className="font-bold">{r.title}</span>
              <span className="text-sm text-ink-soft">{r.about}</span>
            </span>
            {stars?.byRepo[r.name] !== undefined && <span className="text-sm whitespace-nowrap">{count(stars.byRepo[r.name])}</span>}
          </a>
        </li>
      ))}
    </Menu>
  );
}
