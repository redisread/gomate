import { api, web, type BearerUser } from "./helpers";

export interface TrpcBatchItem {
  result?: { data?: unknown };
  error?: { data?: { code?: string; httpStatus?: number; requestId?: string; errors?: unknown } };
}

type TestRequest = (path: string, init?: RequestInit) => Response | Promise<Response>;

function encodedInput(input: unknown): string {
  return encodeURIComponent(JSON.stringify({ 0: input }));
}

export function trpcGet(
  request: TestRequest,
  procedure: string,
  input: unknown = null,
  headers: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    request(`/v1/trpc/${procedure}?batch=1&input=${encodedInput(input)}`, { headers }),
  );
}

export function trpcPost(
  request: TestRequest,
  procedure: string,
  input: unknown = null,
  headers: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    request(`/v1/trpc/${procedure}?batch=1`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ 0: input }),
    }),
  );
}

export async function readTrpc(response: Response): Promise<TrpcBatchItem> {
  const body = (await response.json()) as TrpcBatchItem[];
  return body[0] ?? {};
}

export function trpcData<T>(item: TrpcBatchItem): T {
  if (!item.result || !("data" in item.result)) throw new Error(JSON.stringify(item));
  return item.result.data as T;
}

export function trpcProblem(
  item: TrpcBatchItem,
): NonNullable<NonNullable<TrpcBatchItem["error"]>["data"]> {
  if (!item.error || !item.error.data) throw new Error(JSON.stringify(item));
  return item.error.data;
}

export { api, web, type BearerUser };
