import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

/* Show a bottom notice for mutations that don't handle their own error,
 * mirroring the Muse Space behaviour. */
function showFailureNotice(message: string) {
  window.dispatchEvent(new CustomEvent("app-failure-notice", { detail: message }));
}

function FailureNotice() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onNotice = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail || "操作失败，请稍后重试。");
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 5000);
    };
    window.addEventListener("app-failure-notice", onNotice);
    return () => {
      window.removeEventListener("app-failure-notice", onNotice);
      clearTimeout(timer);
    };
  }, []);
  if (!message) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-full bg-[var(--coral)] px-5 py-3 text-center text-sm font-medium text-white shadow-lg"
    >
      {message}
    </div>
  );
}

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.options.onError) return; // the control shows it inline
      showFailureNotice(error instanceof Error && error.message ? error.message : "操作失败，请稍后重试。");
    },
  }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing root element");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <FailureNotice />
    </QueryClientProvider>
  </StrictMode>,
);
