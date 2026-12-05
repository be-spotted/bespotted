import { QueryClient } from "@tanstack/react-query";

// The screens already handle failures and refresh on their own triggers, so
// the client neither retries nor refetches on focus or reconnect by itself.
export const createAppQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        staleTime: 30_000,
      },
      mutations: { retry: false },
    },
  });
