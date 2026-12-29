/* Standalone replacements for the small pieces of @hatch/space-sdk/client
 * that App.tsx uses, so the same UI runs on the public website. */

export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor?: string }) {
  return (
    <div
      aria-hidden
      style={{
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor: backgroundColor ?? "transparent",
      }}
    />
  );
}

/* Failure notices for mutations without their own onError are shown by the
 * MutationCache handler in main.tsx; this keeps the App.tsx call working. */
export function setFailureNoticeText(_fn: () => string): void {
  /* no-op on the standalone site */
}

export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { dataBase64: btoa(binary), mimeType: file.type };
}
