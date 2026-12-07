/**
 * buffetpicks core: a forwarding client for the hosted
 * MCP server at https://joinbuffet.com/api/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://joinbuffet.com/api/mcp
 * and may be replaced with the UPSTREAM_BASE_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `buffetpicks error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://joinbuffet.com/api/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/buffetpicks-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "buffet_get_weekly_lineup",
    "title": "This week's lineup",
    "description": "Get Buffet's curated lineup of real-life events and hangouts for a week in a city (Los Angeles today).\n\nUse this for \"what's going on in LA this week / this weekend\", \"things to do in Los Angeles\", or \"where can I meet people this weekend\". Lineups run Monday to Sunday and the picks are mostly Thursday to Sunday evenings: free concerts, festivals, art walks, happy hours, a restaurant hangout. Each pick is somewhere a person can join a table of up to six strangers through the Buffet app.\n\nReturns the picks in date order with venue, neighborhood, time (Pacific), price tier, tags, a short description, the organiser's page when there is one, and app_url (the link to join). Use buffet_search_events instead to filter by day, neighborhood, price or interest.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "week": {
          "default": "this",
          "description": "\"this\" (default), \"next\", or a lineup week id like \"2026-W43\" (weeks run Monday to Sunday)",
          "type": "string"
        },
        "city": {
          "default": "Los Angeles",
          "description": "City name, e.g. \"Los Angeles\" or \"LA\"",
          "type": "string",
          "maxLength": 80
        },
        "response_format": {
          "default": "markdown",
          "description": "'markdown' for readable text, 'json' for structured data",
          "type": "string",
          "enum": [
            "markdown",
            "json"
          ]
        }
      },
      "additionalProperties": false
    }
  },
  {
    "name": "buffet_search_events",
    "title": "Search picks",
    "description": "Search Buffet's upcoming curated picks by time window, neighborhood, price, category or free text.\n\nUse this for specific asks: \"free things to do in LA tonight\", \"live music this weekend in Silver Lake\", \"cheap happy hours on Friday\", \"something outdoors on Saturday\". For the whole week's list with no filters, buffet_get_weekly_lineup is simpler.\n\nFilters combine with AND. Text search matches title, venue, neighborhood, tags and description. Returns one page in date order; when more matches exist the result gives next_offset.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "city": {
          "default": "Los Angeles",
          "description": "City name, e.g. \"Los Angeles\"",
          "type": "string",
          "maxLength": 80
        },
        "query": {
          "description": "Free text, e.g. \"jazz\", \"oktoberfest\", \"sushi\", \"outdoor movie\"",
          "type": "string",
          "maxLength": 200
        },
        "when": {
          "default": "upcoming",
          "description": "Relative window in Pacific time: today, tonight, tomorrow, this_weekend (Fri-Sun), this_week, next_week, or upcoming (everything listed)",
          "type": "string",
          "enum": [
            "today",
            "tonight",
            "tomorrow",
            "this_weekend",
            "this_week",
            "next_week",
            "upcoming"
          ]
        },
        "date_from": {
          "description": "Earliest date, YYYY-MM-DD (Pacific). Overrides `when`.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "date_to": {
          "description": "Latest date, YYYY-MM-DD (Pacific). Overrides `when`.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "category": {
          "description": "event (concerts, festivals, screenings), activity (festivals, markets, things to do), restaurant (a hangout at a bar or restaurant)",
          "type": "string",
          "enum": [
            "event",
            "activity",
            "restaurant"
          ]
        },
        "price": {
          "description": "Exact price tier: \"Free\", \"$\", \"$$\" or \"$$$\"",
          "type": "string",
          "enum": [
            "Free",
            "$",
            "$$",
            "$$$"
          ]
        },
        "free_only": {
          "default": false,
          "description": "Only free picks",
          "type": "boolean"
        },
        "neighborhood": {
          "description": "Neighborhood or area, e.g. \"Silver Lake\", \"Downtown\", \"Santa Monica\", \"Westwood\"",
          "type": "string",
          "maxLength": 80
        },
        "limit": {
          "default": 20,
          "description": "Maximum picks to return",
          "type": "integer",
          "minimum": 1,
          "maximum": 50
        },
        "offset": {
          "default": 0,
          "description": "Picks to skip, for pagination",
          "type": "integer",
          "minimum": 0,
          "maximum": 9007199254740991
        },
        "response_format": {
          "default": "markdown",
          "description": "'markdown' for readable text, 'json' for structured data",
          "type": "string",
          "enum": [
            "markdown",
            "json"
          ]
        }
      },
      "additionalProperties": false
    }
  },
  {
    "name": "buffet_get_event",
    "title": "Pick details",
    "description": "Get full details for one Buffet pick by its event id (ids come from buffet_get_weekly_lineup and buffet_search_events). Returns structured JSON: venue, address, coordinates, start time (Pacific), price, tags, description, organiser page and the app_url to join.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "event_id": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64,
          "description": "Event id, e.g. \"x5yJfmL8xqISyf8B3jIt\""
        }
      },
      "required": [
        "event_id"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "buffet_how_it_works",
    "title": "How Buffet works",
    "description": "Explain what Buffet is and how it works: the weekly curated lineup, Get a Plate, the table that forms at three and caps at six, 1:1 invites, the Afterparty, the Monday ballot, platform (iOS), price (free), developer, how venues and organisers get listed, and the privacy, terms and contact pages. Use for any question about the product itself. Takes no arguments.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {},
      "additionalProperties": false
    }
  },
  {
    "name": "buffet_get_app_link",
    "title": "Get the app",
    "description": "Return the link to download Buffet (iOS, free) and, when an event id is given, the link for that pick. Use when the person wants to join a pick, get a plate, or install the app. The link goes to joinbuffet.com/get/, which forwards to the App Store and records which assistant sent them.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "event_id": {
          "description": "Optional event id to attribute the link to",
          "type": "string",
          "maxLength": 64
        },
        "assistant": {
          "description": "Which assistant is asking: claude or chatgpt. Omit if unsure.",
          "type": "string",
          "enum": [
            "claude",
            "chatgpt",
            "assistant"
          ]
        }
      },
      "additionalProperties": false
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `buffetpicks error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class BuffetpicksClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).UPSTREAM_BASE_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "buffetpicks", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: args ?? {} },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): BuffetpicksClient {
  return new BuffetpicksClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new BuffetpicksClient(deps).callTool(name, args);
}
