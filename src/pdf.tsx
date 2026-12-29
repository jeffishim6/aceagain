/* PDF preview using the browser's built-in viewer. On the public site the
 * PDF is served from our own R2 bucket via a signed URL, so a plain iframe
 * is safe here (unlike inside the Muse sandboxed iframe). */

export interface PdfViewerLabels {
  loading: string;
  loadError: string;
  pageError: string;
  previousPage: string;
  nextPage: string;
  pageIndicator: (page: number, total: number) => string;
  navigationAriaLabel: string;
  pageAriaLabel: (page: number, total: number) => string;
}

export function PdfViewer({
  src,
  ariaLabel,
}: {
  src: string;
  ariaLabel: string;
  labels?: PdfViewerLabels;
}) {
  return (
    <div>
      <iframe
        src={src}
        title={ariaLabel}
        className="h-[70vh] w-full border-0"
        loading="lazy"
      />
      <p className="px-4 py-2 text-sm">
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-[var(--teal)] underline"
        >
          在新窗口打开 PDF
        </a>
      </p>
    </div>
  );
}
