import { AnnotationMode, getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

export async function previewMenuPdf(viewer: HTMLElement, url: string): Promise<void> {
  const canvas = viewer.querySelector("canvas");
  const controls = viewer.querySelector<HTMLElement>(".menu-page__pdf-controls");
  const previous = viewer.querySelector<HTMLButtonElement>("[data-pdf-previous]");
  const next = viewer.querySelector<HTMLButtonElement>("[data-pdf-next]");
  const status = viewer.querySelector("[role=status]");
  if (!canvas || !controls || !previous || !next || !status) return;

  const task = getDocument({ url, withCredentials: false, useWasm: false });
  let current = 1;
  try {
    const pdf = await task.promise;
    const show = async (pageNumber: number) => {
      previous.disabled = next.disabled = true;
      try {
        const page = await pdf.getPage(pageNumber);
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(1200 / size.width, 1800 / size.height) });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE }).promise;
        current = pageNumber;
        canvas.hidden = false;
        controls.hidden = pdf.numPages === 1;
        status.textContent = `Page ${current} of ${pdf.numPages}`;
        previous.disabled = current === 1;
        next.disabled = current === pdf.numPages;
      } catch {
        canvas.hidden = controls.hidden = true;
        await task.destroy();
      }
    };
    await show(current);
    previous.addEventListener("click", () => void show(current - 1));
    next.addEventListener("click", () => void show(current + 1));
  } catch {
    await task.destroy();
  }
}
