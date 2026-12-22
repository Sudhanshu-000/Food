'use client';

import { Camera, CheckCircle2, RefreshCw, UploadCloud, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LivePhoto, LivePhotoPurpose, PhotoUploadSignature } from '@ghar-ka-khana/shared-types';
import { api, errorMessage } from './api';
import { Button, cn } from './ui';

export interface CloudinaryUploadResult {
  secure_url: string;
  public_id: string;
  width?: number;
  height?: number;
}

/**
 * Uploads a live camera capture to Cloudinary using a short-lived signed payload
 * issued by auth-service. `capturedAt` is the moment the shutter was pressed.
 */
export async function uploadLiveCapture(
  purpose: LivePhotoPurpose,
  blob: Blob,
  capturedAt: string,
): Promise<LivePhoto> {
  const signature = await api.post<PhotoUploadSignature>('/auth/photos/sign', { purpose });
  const form = new FormData();
  form.append('file', blob, 'live-capture.jpg');
  form.append('api_key', signature.apiKey);
  form.append('timestamp', String(signature.timestamp));
  form.append('signature', signature.signature);
  form.append('folder', signature.folder);
  form.append('public_id', signature.publicId);
  if (signature.context) form.append('context', signature.context);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`,
    { method: 'POST', body: form },
  );
  const json = (await response.json().catch(() => null)) as
    | (CloudinaryUploadResult & { error?: { message?: string } })
    | null;
  if (!response.ok || !json?.secure_url || !json.public_id) {
    throw new Error(json?.error?.message ?? 'Photo upload failed. Please try again.');
  }
  return {
    url: json.secure_url,
    publicId: json.public_id,
    source: 'LIVE_CAMERA',
    capturedAt: new Date(capturedAt),
    ...(json.width ? { width: json.width } : {}),
    ...(json.height ? { height: json.height } : {}),
  };
}

export function LiveCameraCapture({
  purpose,
  label,
  onUploaded,
  className,
}: {
  purpose: LivePhotoPurpose;
  label: string;
  onUploaded: (photo: LivePhoto) => void;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => stopStream, [stopStream]);

  const startCamera = async () => {
    setError(null);
    setPreviewUrl(null);
    setDone(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera is not available in this browser. Use HTTPS or localhost.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setOpen(true);
      // Wait for the <video> element to mount.
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch (err) {
      setError(errorMessage(err));
      setOpen(false);
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const capturedAt = new Date().toISOString();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not capture photo on this device.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopStream();
    setOpen(false);
    setBusy(true);
    setError(null);
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          setBusy(false);
          setError('Could not capture photo. Please try again.');
          return;
        }
        try {
          const photo = await uploadLiveCapture(purpose, blob, capturedAt);
          setPreviewUrl(photo.url);
          setDone(true);
          onUploaded(photo);
        } catch (err) {
          setError(errorMessage(err));
        } finally {
          setBusy(false);
        }
      },
      'image/jpeg',
      0.9,
    );
  };

  return (
    <div className={cn('space-y-2', className)}>
      <p className="text-sm font-medium text-stone-700">{label}</p>
      {!open && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={startCamera} loading={busy}>
            {done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Camera className="h-4 w-4" />}
            {done ? 'Retake live photo' : busy ? 'Uploading…' : previewUrl ? 'Retake photo' : 'Open live camera'}
          </Button>
          {previewUrl && (
            <a href={previewUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-orange-700 underline">
              View captured photo
            </a>
          )}
          {!previewUrl && !busy && (
            <span className="inline-flex items-center gap-1 text-xs text-stone-500">
              <UploadCloud className="h-3.5 w-3.5" /> Live camera only — gallery uploads are disabled.
            </span>
          )}
        </div>
      )}

      {open && (
        <div className="overflow-hidden rounded-xl border border-stone-300 bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
          <div className="flex items-center justify-between gap-2 bg-stone-900 p-2">
            <Button type="button" variant="ghost" size="sm" className="text-white hover:bg-stone-800" onClick={() => { stopStream(); setOpen(false); }}>
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button type="button" size="sm" onClick={capture}>
              <Camera className="h-4 w-4" /> Capture photo
            </Button>
          </div>
        </div>
      )}

      {previewUrl && !open && (
        <div className="relative w-40 overflow-hidden rounded-lg border border-stone-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Live capture preview" className="h-28 w-full object-cover" />
          <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            LIVE
          </span>
        </div>
      )}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
      {!previewUrl && done === false && busy === false && open === false && error === null && (
        <button type="button" onClick={startCamera} className="hidden" aria-hidden="true">
          <RefreshCw className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
