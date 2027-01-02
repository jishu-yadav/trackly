"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  X,
  RotateCcw,
  Check,
  SwitchCamera,
  Upload,
  AlertCircle,
} from "lucide-react";

export function CameraCaptureModal({
  open,
  onClose,
  onCaptured,
  title = "Capture Receipt Photo",
}: {
  open: boolean;
  onClose: () => void;
  onCaptured: (file: File) => void;
  title?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      stopStream();
      setCameraError(null);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          "Live camera preview is not supported in this browser. Use the Device Camera or Upload button below."
        );
        return;
      }

      setStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access or use Device Camera / Upload below."
            : "Could not access the camera. You can still use Device Camera or Upload a photo below.";
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
      setCapturedFile(null);
      setCameraError(null);
      return;
    }
    if (!capturedUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedUrl, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    };
  }, [stopStream, capturedUrl]);

  if (!open) return null;

  function handleSnap() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-camera-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopStream();
        if (capturedUrl) URL.revokeObjectURL(capturedUrl);
        setCapturedFile(file);
        setCapturedUrl(URL.createObjectURL(blob));
      },
      "image/jpeg",
      0.88
    );
  }

  function handleRetake() {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
  }

  function handleConfirm() {
    if (!capturedFile) return;
    const file = capturedFile;
    stopStream();
    onCaptured(file);
    onClose();
  }

  function handleFallbackFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopStream();
    onCaptured(file);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-bold">{title}</h3>
          </div>
          <div className="flex items-center gap-1.5">
            {!capturedUrl && !cameraError && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === "environment" ? "user" : "environment"))
                }
                title="Switch camera"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                <SwitchCamera className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              aria-label="Close camera"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewport */}
        <div className="relative aspect-[3/4] sm:aspect-[4/3] w-full bg-black flex items-center justify-center overflow-hidden">
          {capturedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={capturedUrl}
              alt="Captured receipt preview"
              className="h-full w-full object-contain"
            />
          ) : cameraError ? (
            <div className="p-6 text-center space-y-4 max-w-sm">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {cameraError}
              </p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Camera className="h-4 w-4" />
                  Open Device Camera
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Upload className="h-4 w-4" />
                  Upload File
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
              {/* Subtle framing guide for receipts */}
              <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-dashed border-white/35" />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-slate-200">
                  Starting camera…
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Hidden fallback inputs */}
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFallbackFile}
          className="hidden"
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
          onChange={handleFallbackFile}
          className="hidden"
        />

        {/* Controls Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-slate-900 px-5 py-4">
          {capturedUrl ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Check className="h-4 w-4" />
                Use Photo & Scan
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload
              </button>

              {!cameraError && (
                <button
                  type="button"
                  disabled={starting}
                  onClick={handleSnap}
                  aria-label="Take receipt photo"
                  className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-white/80 bg-indigo-600 text-white shadow-lg active:scale-95 transition disabled:opacity-50"
                >
                  <Camera className="h-6 w-6" />
                </button>
              )}

              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <Camera className="h-3.5 w-3.5" />
                Native
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
