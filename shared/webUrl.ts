/** Only public HTTPS recipe/image URLs. Never pass app links or device URLs to fetch. */
export function websiteUrl(input: string, base?: string): string {
  let url: URL;
  try {
    const value = input.trim();
    url = new URL(
      base
        ? value
        : /^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(value)
          ? `https://${value}`
          : value,
      base,
    );
  } catch {
    throw new Error(
      "Enter a complete recipe website link, such as https://example.com/recipe.",
    );
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ||
    /(^|\.)(localhost|local|internal|lan|home|test|invalid|example)$/.test(
      host,
    ) ||
    /(?:^|\.)(?:\d{1,3}\.){3}\d{1,3}(?:\.|$)/.test(host)
  )
    throw new Error(
      "Use a public HTTPS website link. Local addresses, sign-in details and other link types are not supported.",
    );
  url.hash = "";
  return url.href;
}
