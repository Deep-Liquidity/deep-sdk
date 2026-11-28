/**
 * Token metadata upload to DEEP (POST /v1/metadata on the DEEP API). A launchpad built on the
 * SDK should host its tokens' logo and metadata JSON here: the logo then shows on DEEP from the
 * first block. Metadata hosted elsewhere still works; DEEP's indexer copies the logo onto its
 * own storage a little later, when it can fetch it.
 *
 * The API checks the image (PNG, JPEG, GIF or WebP by content, up to 1 MB; no SVG, no image
 * URLs) and the links, and returns the metadata URI to pass to create_token.
 */

export const DEEP_API_URL = "https://api.deepliquidity.fun";
/** The upload limit the API enforces. */
export const METADATA_IMAGE_MAX_BYTES = 1024 * 1024;

export interface TokenMetadataInput {
  name: string;
  symbol: string;
  /** The logo bytes (PNG, JPEG, GIF or WebP). */
  image: Blob | Uint8Array;
  description?: string;
  website?: string;
  /** X profile URL or @handle. */
  x?: string;
  telegram?: string;
  discord?: string;
}

export interface UploadTokenMetadataOptions {
  /** DEEP API base (default: mainnet). */
  apiUrl?: string;
  /** A developer-portal API key, sent as x-api-key (never in the URL). */
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export interface UploadedTokenMetadata {
  /** The metadata JSON URI: pass it to create_token as `uri`. */
  uri: string;
  /** The logo's URL on DEEP's storage. */
  imageUrl: string;
}

export class MetadataUploadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "MetadataUploadError";
  }
}

export async function uploadTokenMetadata(
  input: TokenMetadataInput,
  opts: UploadTokenMetadataOptions = {},
): Promise<UploadedTokenMetadata> {
  const blob =
    input.image instanceof Uint8Array ? new Blob([new Uint8Array(input.image)]) : input.image;
  if (blob.size > METADATA_IMAGE_MAX_BYTES)
    throw new MetadataUploadError(413, "image exceeds 1 MB");
  const form = new FormData();
  form.set("name", input.name);
  form.set("symbol", input.symbol);
  for (const k of ["description", "website", "x", "telegram", "discord"] as const) {
    const v = input[k];
    if (v) form.set(k, v);
  }
  // Files last: the API reads the text fields before the image.
  form.set("image", blob, "logo");
  const headers: Record<string, string> = {};
  if (opts.apiKey) headers["x-api-key"] = opts.apiKey;
  const base = (opts.apiUrl ?? DEEP_API_URL).replace(/\/+$/, "");
  const res = await (opts.fetchImpl ?? fetch)(`${base}/v1/metadata`, {
    method: "POST",
    body: form,
    headers,
  });
  const body = (await res.json().catch(() => null)) as {
    uri?: string;
    imageUrl?: string;
    error?: string;
  } | null;
  if (!res.ok || !body?.uri || !body.imageUrl)
    throw new MetadataUploadError(
      res.status,
      body?.error ?? `metadata upload failed (${res.status})`,
    );
  return { uri: body.uri, imageUrl: body.imageUrl };
}
