import { extractHtml, type ParseHtml } from "./html";
import { extractText } from "./text";
import { ExtractError, type ExtractedDocument } from "./types";

export const FETCH_ENDPOINT = "/api/fetch";

export interface UrlDeps {
  fetchImpl?: typeof fetch;
  parseHtml?: ParseHtml;
  signal?: AbortSignal;
}

const STATUS_MESSAGES: Record<number, string> = {
  403: "The fetch service refused this request. Open the page from the fourfold site and try again.",
  413: "That page is larger than the 2 MB limit. Save the text and upload it instead.",
  415: "That address is not a web page or text file. Download it and upload the file instead.",
  429: "Too many fetches from this connection. Wait a minute and try again.",
  503: "The fetch service is unavailable right now. Try again later, or paste the text instead.",
  504: "The page took too long to answer (over 10 seconds). Try again, or paste the text instead.",
};

/** Largest reply read from the fetch route, and the cap for an error body. */
const MAX_REPLY_BYTES = 6 * 1024 * 1024;
const MAX_ERROR_BYTES = 64 * 1024;

class BodyTooLarge extends Error {}

/** Read a body as text within a byte budget. Uses text() only when there is no stream. */
async function readLimited(res: Response, limit: number): Promise<string> {
  const declared = Number(res.headers?.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await res.body?.cancel().catch(() => undefined);
    throw new BodyTooLarge();
  }
  if (res.body === null || res.body === undefined) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

const HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const TEXT_TYPES = new Set(["text/plain", "text/markdown"]);

function validate(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ExtractError(
      "That is not a web address. Enter a full address that starts with http:// or https://.",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ExtractError(
      "Only http and https addresses are supported. Download the file and upload it instead.",
    );
  }
  return trimmed;
}

async function failure(res: Response): Promise<ExtractError> {
  const known = STATUS_MESSAGES[res.status];
  if (known) return new ExtractError(known);
  try {
    const body = JSON.parse(await readLimited(res, MAX_ERROR_BYTES)) as { message?: unknown };
    if (typeof body.message === "string" && body.message) return new ExtractError(body.message);
  } catch {
    // Fall through to the generic sentence.
  }
  return new ExtractError(`The fetch service answered ${res.status}. Try again or paste the text instead.`);
}

/** Fetch a page through the Worker and turn it into plain text. */
export async function extractUrl(url: string, deps: UrlDeps = {}): Promise<ExtractedDocument> {
  const clean = validate(url);
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  let res: Response;
  try {
    res = await fetchImpl(FETCH_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: clean }),
      signal: deps.signal,
      // Never follow a redirect from the fetch route.
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new ExtractError(
      "Could not reach the fetch service. Check your connection and try again, or paste the text instead.",
      { cause: err },
    );
  }
  if (!res.ok) throw await failure(res);

  let reply: { url?: unknown; contentType?: unknown; text?: unknown };
  try {
    reply = JSON.parse(await readLimited(res, MAX_REPLY_BYTES));
  } catch (err) {
    if (err instanceof BodyTooLarge) {
      throw new ExtractError("The page is too large to read here. Save the text and upload it instead.");
    }
    reply = {};
  }
  if (typeof reply.text !== "string" || typeof reply.contentType !== "string") {
    throw new ExtractError("The fetch service sent an unreadable reply. Try again or paste the text instead.");
  }
  const source = typeof reply.url === "string" && reply.url ? reply.url : clean;
  const type = reply.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  let doc: ExtractedDocument;
  if (HTML_TYPES.has(type)) doc = await extractHtml(reply.text, source, deps.parseHtml);
  else if (TEXT_TYPES.has(type)) doc = extractText(reply.text, source, type === "text/markdown" ? "markdown" : "text");
  else {
    throw new ExtractError(
      `The response from ${clean} is not text or a web page (${type || "no type"}). Download the file and upload it instead.`,
    );
  }
  return { ...doc, kind: "url" };
}
