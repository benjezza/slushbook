import { websiteUrl } from "./webUrl.ts";
import { MAX_HTML_BYTES, extractWebsiteRecipes } from "./websiteImport.ts";
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** Follow only validated public HTTPS redirects. Stream and cap decoded response bytes. */
export async function readWebsite(
  url: string,
  fetcher: Fetcher,
  options: { kind: "html" | "image"; signal?: AbortSignal; timeoutMs?: number },
) {
  let current = websiteUrl(url);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, options.timeoutMs ?? 20000),
    limit = options.kind === "html" ? MAX_HTML_BYTES : 5000000;
  try {
    for (let attempt = 0; attempt <= 5; attempt++) {
      const response = await fetcher(current, {
        method: "GET",
        credentials: "omit",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept:
            options.kind === "html"
              ? "text/html, application/xhtml+xml"
              : "image/jpeg, image/png, image/webp",
        },
      });
      if (REDIRECTS.has(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location)
          throw new Error("This website redirected without a destination.");
        current = websiteUrl(location, current);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(
          response.status === 401 || response.status === 403
            ? "This website requires a login or blocks direct recipe imports. Open it in your browser and copy the recipe manually."
            : `The website returned an error (${response.status}). Try again later.`,
        );
      }
      if (response.url) websiteUrl(response.url);
      const mime =
        response.headers
          .get("content-type")
          ?.split(";")[0]
          .trim()
          .toLowerCase() ?? "";
      if (
        options.kind === "image"
          ? !["image/jpeg", "image/png", "image/webp"].includes(mime)
          : mime && !["text/html", "application/xhtml+xml"].includes(mime)
      ) {
        await response.body?.cancel();
        throw new Error(
          options.kind === "html"
            ? "This link is not an HTML recipe webpage."
            : "The recipe image is not a supported photo format.",
        );
      }
      if (Number(response.headers.get("content-length") ?? 0) > limit) {
        await response.body?.cancel();
        throw new Error("This download is too large to import.");
      }
      if (!response.body)
        throw new Error("The website returned an empty response.");
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let length = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          length += part.value.byteLength;
          if (length > limit) {
            controller.abort();
            throw new Error("This download is too large to import.");
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { bytes, url: current, mime };
    }
    throw new Error(
      "This website redirected too many times. Paste the final recipe page link.",
    );
  } catch (e) {
    if (controller.signal.aborted)
      throw new Error(
        options.signal?.aborted
          ? "Import cancelled."
          : "The download timed out or exceeded the import size limit. Try again on a reliable connection.",
      );
    throw e instanceof Error
      ? e
      : new Error(
          "Could not download this recipe. Check your connection and try again.",
        );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}
export async function fetchWebsiteRecipes(
  url: string,
  fetcher: Fetcher,
  signal?: AbortSignal,
) {
  const page = await readWebsite(url, fetcher, { kind: "html", signal });
  return extractWebsiteRecipes(new TextDecoder().decode(page.bytes), page.url);
}
