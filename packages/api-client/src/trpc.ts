import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@gomate/api-contract";

export interface TrpcClientOptions {
  origin: string;
  accessToken?: string | null;
  getAccessToken?: () => string | null;
  fetch?: typeof fetch;
}

export type GoMateTrpcClient = ReturnType<typeof createTRPCProxyClient<AppRouter>>;

export function createTrpcClient(options: TrpcClientOptions): GoMateTrpcClient {
  const request = options.fetch ?? fetch;
  return createTRPCProxyClient<AppRouter>({
    links: [
      httpBatchLink({
        url: new URL("/v1/trpc", options.origin).toString(),
        headers: () => {
          const accessToken = options.getAccessToken
            ? options.getAccessToken()
            : options.accessToken;
          return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
        },
        fetch: (input, init) => request(input, { ...init, credentials: "same-origin" }),
      }),
    ],
  });
}
