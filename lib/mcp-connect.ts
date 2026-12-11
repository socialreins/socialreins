// What a person pastes into an AI assistant to connect it to SocialReins: one address that holds the key (`/mcp/<token>`),
// for assistants that cannot send a header. The same token works as a bearer header; brain treats the two the same.

/** The MCP address that carries the token, for an assistant that can only be given an address. */
export const mcpUrl = (brain: string, secret: string) => `${brain.replace(/\/$/, "")}/mcp/${secret}`;

/** The one-line command for Claude Code. */
export const claudeCodeCommand = (url: string) => `claude mcp add --transport http socialreins ${url}`;

/** The settings-file entry for Cursor, VS Code, Windsurf and other clients that read an `mcpServers` file. */
export const jsonConfig = (url: string) => JSON.stringify({ mcpServers: { socialreins: { type: "http", url } } }, null, 2);

/** The sentence to hand an AI agent so it connects itself, then checks the connection. */
export const connectPrompt = (url: string) =>
  [
    "Connect yourself to my SocialReins MCP server.",
    `Name: socialreins. Transport: streamable HTTP. Address: ${url}`,
    "The address holds a secret key: never print it back to me and never write it into a file that is committed or shared.",
    `In Claude Code run: ${claudeCodeCommand(url)}`,
    "In Cursor, VS Code, Windsurf or another client, add it to the MCP settings file as a server named socialreins with type http and that address, then reload.",
    "When it is connected, call list-social-sets and tell me what you see.",
  ].join("\n");

/** The prompt for an assistant that signs in on its own (Claude, ChatGPT): the plain address, no key. */
export const signInPrompt = (brain: string) =>
  `Add a custom MCP connector named SocialReins with the address ${brain.replace(/\/$/, "")}/mcp . It signs in through my browser: I will pick the team and allow it. Then call list-social-sets and tell me what you see.`;
