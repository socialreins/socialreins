// Small marks for the assistants a docs page can be opened in. Drawn here, simplified, in each one's colour, so the menu shows who
// it opens without a text label to read; the name is always the link's accessible name.
export type Assistant = "chatgpt" | "claude" | "gemini";

export function AssistantIcon({ name, className = "size-4" }: { name: Assistant; className?: string }) {
  if (name === "claude")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="#D97757" strokeWidth="2.6" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M12 3.2v5.6" transform={`rotate(${i * 30} 12 12)`} />
        ))}
      </svg>
    );
  if (name === "gemini")
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id="gemini-mark" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4285F4" />
            <stop offset="0.55" stopColor="#9B72CB" />
            <stop offset="1" stopColor="#D96570" />
          </linearGradient>
        </defs>
        <path d="M12 1.5C12.6 7.6 16.4 11.4 22.5 12 16.4 12.6 12.6 16.4 12 22.5 11.4 16.4 7.6 12.6 1.5 12 7.6 11.4 11.4 7.6 12 1.5Z" fill="url(#gemini-mark)" />
      </svg>
    );
  // ChatGPT: six loops around a centre, in the page's ink.
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x="9" y="2.2" width="6" height="10.6" rx="3" transform={`rotate(${i * 60} 12 12)`} />
      ))}
    </svg>
  );
}

// Where each one opens with the prompt in its box. Gemini has no address that takes a prompt, so its link opens Gemini and the
// prompt is copied for pasting (`copies`).
export function assistants(prompt: string): { id: Assistant; name: string; href: string; copies: boolean }[] {
  const q = encodeURIComponent(prompt);
  return [
    { id: "chatgpt", name: "ChatGPT", href: `https://chatgpt.com/?q=${q}`, copies: false },
    { id: "claude", name: "Claude", href: `https://claude.ai/new?q=${q}`, copies: false },
    { id: "gemini", name: "Gemini", href: "https://gemini.google.com/app", copies: true },
  ];
}
