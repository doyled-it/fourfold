// A scripted fetch for provider tests. No network is ever touched.
export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyText: string;
  body: any;
  signal: AbortSignal | undefined;
  redirect: RequestRedirect | undefined;
}

type Plain = { status: number; body: unknown } | { throws: unknown } | { response: Response };
export type Step = Plain | ((call: Call) => Plain | Promise<Plain>);

export function jsonRes(status: number, body: unknown): { status: number; body: unknown } {
  return { status, body };
}

export function fakeFetch(steps: Step[]): { fetchImpl: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  let i = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    const bodyText = typeof init?.body === "string" ? init.body : "";
    let body: any = null;
    try {
      body = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      body = null;
    }
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers,
      bodyText,
      body,
      signal: init?.signal ?? undefined,
      redirect: init?.redirect,
    };
    calls.push(call);
    const picked: Step | undefined = steps[Math.min(i, steps.length - 1)];
    i += 1;
    const step: Plain | undefined = typeof picked === "function" ? await picked(call) : picked;
    if (step === undefined) throw new Error("fakeFetch: no step");
    if ("throws" in step) throw step.throws;
    if ("response" in step) return step.response;
    const text = typeof step.body === "string" ? step.body : JSON.stringify(step.body);
    return new Response(text, { status: step.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

export const KEY = "sk-test-SECRETSECRETSECRET1234";

export function answers(ids: number[], over: Partial<{ basis: string; quote: string; answer: string }> = {}) {
  return {
    answers: ids.map((id) => ({ id, basis: "stated", quote: "q", answer: "agree", ...over })),
  };
}

export function anthropicOk(reply: unknown) {
  return jsonRes(200, { content: [{ type: "tool_use", name: "answer", input: reply }], stop_reason: "tool_use" });
}

export function chatOk(content: string) {
  return jsonRes(200, { choices: [{ message: { role: "assistant", content } }] });
}

/** The rejection of a promise that must reject. */
export async function rejection(p: Promise<unknown>): Promise<any> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
}
