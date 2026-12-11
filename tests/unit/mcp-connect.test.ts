import { describe, expect, it } from "vitest";
import { claudeCodeCommand, connectPrompt, jsonConfig, mcpUrl, signInPrompt } from "@/lib/mcp-connect";

const url = mcpUrl("https://brain.example.com/", "sr_team_live_abc");

describe("MCP connect snippets", () => {
  it("puts the token in the address, without a double slash", () => {
    expect(url).toBe("https://brain.example.com/mcp/sr_team_live_abc");
  });
  it("makes the Claude Code command and a valid JSON config from it", () => {
    expect(claudeCodeCommand(url)).toBe(`claude mcp add --transport http socialreins ${url}`);
    expect(JSON.parse(jsonConfig(url))).toEqual({ mcpServers: { socialreins: { type: "http", url } } });
  });
  it("tells the agent to keep the key secret and to check the connection", () => {
    const p = connectPrompt(url);
    expect(p).toContain(url);
    expect(p).toMatch(/never print it back/);
    expect(p).toContain("list-social-sets");
  });
  it("gives the sign-in assistants the plain address, with no key", () => {
    expect(signInPrompt("https://brain.example.com/")).toContain("https://brain.example.com/mcp ");
    expect(signInPrompt("https://brain.example.com")).not.toContain("sr_");
  });
});
