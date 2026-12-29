import { supabase } from './supabase';

/**
 * Global cache and microtask batcher for Supabase Storage signed URLs.
 *
 * Multiple <SecureImage> components mounting in the same frame (e.g. a grid of
 * 48 screenshot thumbnails) coalesce into a single `createSignedUrls` request
 * per bucket instead of firing 48 parallel HTTP calls.
 */

interface CachedUrl {
    url: string;
    expiresAt: number;
}

const cache = new Map<string, CachedUrl>();
const inFlight = new Map<string, Promise<string | null>>();

interface PendingRequest {
    cacheKey: string;
    storagePath: string;
    resolve: (url: string | null) => void;
}

const MAX_BATCH_SIZE = 100;
const pendingBatches = new Map<string, { expirySeconds: number; items: PendingRequest[] }>();
let flushScheduled = false;

/**
 * Gets a cached signed URL for a given bucket and path.
 * Returns null if not found or expired.
 */
export function getCachedUrl(bucket: string, path: string): string | null {
    const key = `${bucket}:${path}`;
    const cached = cache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
    }

    if (cached) {
        cache.delete(key);
    }

    return null;
}

/**
 * Stores a signed URL in the cache.
 * @param bucket - The storage bucket
 * @param path - The file path in the bucket
 * @param url - The signed URL
 * @param expiresInSeconds - How long the URL is valid for
 */
export function setCachedUrl(bucket: string, path: string, url: string, expiresInSeconds: number): void {
    const key = `${bucket}:${path}`;
    // Buffer of 5 minutes to avoid race conditions near expiry
    const expiresAt = Date.now() + Math.max(60, expiresInSeconds - 300) * 1000;

    cache.set(key, { url, expiresAt });
}

async function flushPendingBatches(): Promise<void> {
    flushScheduled = false;
    const batches = Array.from(pendingBatches.entries());
    pendingBatches.clear();

    await Promise.all(
        batches.map(async ([bucket, { expirySeconds, items }]) => {
            for (let offset = 0; offset < items.length; offset += MAX_BATCH_SIZE) {
                const chunk = items.slice(offset, offset + MAX_BATCH_SIZE);
                const uniqueStoragePaths = Array.from(new Set(chunk.map((item) => item.storagePath)));

                try {
                    const { data, error } = await supabase.storage
                        .from(bucket)
                        .createSignedUrls(uniqueStoragePaths, expirySeconds);

                    if (error || !data) {
                        throw error || new Error('Empty signed URL batch response');
                    }

                    const signedByPath = new Map<string, string>();
                    for (const entry of data) {
                        if (entry.path && entry.signedUrl && !entry.error) {
                            signedByPath.set(entry.path, entry.signedUrl);
                        }
                    }

                    for (const item of chunk) {
                        const signed = signedByPath.get(item.storagePath) ?? null;
                        if (signed) {
                            setCachedUrl(bucket, item.cacheKey.slice(bucket.length + 1), signed, expirySeconds);
                        }
                        item.resolve(signed);
                    }
                } catch (err) {
                    console.error(`Batch signing failed for bucket "${bucket}":`, err);
                    for (const item of chunk) {
                        item.resolve(null);
                    }
                }
            }
        })
    );
}

/**
 * Resolves a signed URL for `storagePath` inside `bucket`, reusing the in-memory
 * cache, deduplicating concurrent callers, and batching misses in the same tick
 * into a single `createSignedUrls` call.
 */
export function resolveSignedUrl(
    bucket: string,
    rawPath: string,
    storagePath: string,
    expirySeconds = 86400
): Promise<string | null> {
    const cached = getCachedUrl(bucket, rawPath);
    if (cached) return Promise.resolve(cached);

    const cacheKey = `${bucket}:${rawPath}`;
    const existing = inFlight.get(cacheKey);
    if (existing) return existing;

    const promise = new Promise<string | null>((resolve) => {
        let bucketQueue = pendingBatches.get(bucket);
        if (!bucketQueue) {
            bucketQueue = { expirySeconds, items: [] };
            pendingBatches.set(bucket, bucketQueue);
        }
        bucketQueue.items.push({ cacheKey, storagePath, resolve });

        if (!flushScheduled) {
            flushScheduled = true;
            queueMicrotask(() => {
                void flushPendingBatches();
            });
        }
    }).finally(() => {
        inFlight.delete(cacheKey);
    });

    inFlight.set(cacheKey, promise);
    return promise;
}

/**
 * Clears the cache. Useful for logout or debugging.
 */
export function clearUrlCache(): void {
    cache.clear();
    inFlight.clear();
}
