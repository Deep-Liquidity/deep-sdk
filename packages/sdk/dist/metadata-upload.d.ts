/**
 * Token metadata upload to DEEP (POST /v1/metadata on the DEEP API). A launchpad built on the
 * SDK should host its tokens' logo and metadata JSON here: the logo then shows on DEEP from the
 * first block. Metadata hosted elsewhere still works; DEEP's indexer copies the logo onto its
 * own storage a little later, when it can fetch it.
 *
 * The API checks the image (PNG, JPEG, GIF or WebP by content, up to 1 MB; no SVG, no image
 * URLs) and the links, and returns the metadata URI to pass to create_token.
 */
export declare const DEEP_API_URL = "https://api.deepliquidity.fun";
/** The upload limit the API enforces. */
export declare const METADATA_IMAGE_MAX_BYTES: number;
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
export declare class MetadataUploadError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
export declare function uploadTokenMetadata(input: TokenMetadataInput, opts?: UploadTokenMetadataOptions): Promise<UploadedTokenMetadata>;
