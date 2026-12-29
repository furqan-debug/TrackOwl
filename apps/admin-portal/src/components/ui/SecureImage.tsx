import React, { useState, useEffect } from 'react';
import { Loader2, ImageOff } from 'lucide-react';
import { getCachedUrl, resolveSignedUrl } from '../../lib/urlCache';

interface SecureImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    path: string;
    bucket?: string;
    fallback?: React.ReactNode;
}

const EXPIRY_SECONDS = 86400; // 24 hours

function extractStoragePath(path: string): string {
    if (path.includes('.supabase.co/storage/v1/object/')) {
        const parts = path.split('/avatars/');
        if (parts.length > 1) {
            return parts[1];
        }
    }
    return path;
}

interface AsyncResult {
    key: string;
    url: string | null;
    error: boolean;
}

export function SecureImage({
    path,
    bucket = 'screenshots',
    className,
    fallback,
    loading: imgLoading = 'lazy',
    decoding = 'async',
    ...props
}: SecureImageProps) {
    const requestKey = `${bucket}:${path}`;
    const isDirectExternal = Boolean(
        path && path.startsWith('http') && !path.includes('.supabase.co/storage/v1/object/')
    );
    const syncUrl = path ? (isDirectExternal ? path : getCachedUrl(bucket, path)) : null;

    const [asyncState, setAsyncState] = useState<AsyncResult | null>(null);

    useEffect(() => {
        if (!path || syncUrl) return;

        let cancelled = false;
        const storagePath = extractStoragePath(path);

        resolveSignedUrl(bucket, path, storagePath, EXPIRY_SECONDS).then((signedUrl) => {
            if (cancelled) return;
            setAsyncState({
                key: requestKey,
                url: signedUrl,
                error: !signedUrl,
            });
        });

        return () => {
            cancelled = true;
        };
    }, [path, bucket, syncUrl, requestKey]);

    const resolvedState = asyncState?.key === requestKey ? asyncState : null;
    const url = syncUrl ?? resolvedState?.url ?? null;
    const error = !path || Boolean(resolvedState?.error);
    const loading = Boolean(path) && !syncUrl && !resolvedState;

    if (loading) {
        if (fallback) {
            return <>{fallback}</>;
        }
        return (
            <div className={`flex items-center justify-center bg-surface-hover/50 ${className}`}>
                <Loader2 className="w-5 h-5 animate-spin text-blue-600/20" />
            </div>
        );
    }

    if (error || !url) {
        if (fallback) {
            return <>{fallback}</>;
        }
        return (
            <div className={`flex items-center justify-center bg-main text-text-muted ${className}`}>
                <ImageOff className="w-5 h-5" />
            </div>
        );
    }

    return <img src={url} className={className} loading={imgLoading} decoding={decoding} {...props} />;
}
