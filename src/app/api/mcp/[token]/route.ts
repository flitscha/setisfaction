import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createCoachServer } from "@/server/coach/mcp";
import { resolveCoachToken } from "@/server/coach/settings";

// Where an AI assistant connects as a training coach (an MCP server, which
// Claude calls a connector). The personal link itself is the credential, so a
// user only ever has to copy and paste one thing.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const userId = await resolveCoachToken(token);
  // Not 401: that would make a client offer a sign-in that doesn't exist.
  if (!userId) return Response.json({ error: "This Setisfaction link is no longer valid." }, { status: 404 });

  const { origin, pathname } = new URL(request.url);
  const server = createCoachServer(userId, origin + pathname);
  // Stateless: serverless functions share no memory between requests.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

// No event stream and no session to end; clients carry on without them.
function notAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export { notAllowed as GET, notAllowed as DELETE };
