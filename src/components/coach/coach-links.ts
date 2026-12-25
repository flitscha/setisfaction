// Where the user adds the link, and a new chat that already has the first
// message typed in.
export const CLAUDE_CONNECTORS_URL = "https://claude.ai/customize/connectors";

export function claudeChatUrl(message: string) {
  return `https://claude.ai/new?q=${encodeURIComponent(message)}`;
}
