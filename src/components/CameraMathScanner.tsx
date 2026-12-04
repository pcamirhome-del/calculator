import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ArrowRight,
  Camera,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  RotateCcw,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react';
import { Language, Translations } from '../utils/i18n';
import { NormalizedCropRect, preprocessMathImage } from '../utils/imagePreprocessor';
import {
  OcrProgress,
  expressionToLatex,
  recognizeMathFromCanvas,
  solveMathExpression,
} from '../utils/ocrMathSolver';

interface CameraMathScannerProps {
  open: boolean;
  onClose: () => void;
  onSendToCalculator: (value: string) => void;
  lang: Language;
  t: Translations;
}

const KatexBlock: React.FC<{ latex: string; displayMode?: boolean; className?: string }> = ({
  latex,
  displayMode = false,
  className = '',
}) => {
  const html = useMemo(() => {
    if (!latex) return '';
    try {
      return katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return latex;
    }
  }, [latex, displayMode]);

  return (
    <div
      dir="ltr"
      className={`overflow-x-auto no-scrollbar ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

type DragMode =
  | null
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se';

export const CameraMathScanner: React.FC<CameraMathScannerProps> = ({
  open,
  onClose,
  onSendToCalculator,
  lang,
  t,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [sourceMode, setSourceMode] = useState<'camera' | 'image'>('camera');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  // Normalized crop rectangle [0..1]
  const [crop, setCrop] = useState<NormalizedCropRect>({
    x: 0.1,
    y: 0.34,
    width: 0.8,
    height: 0.24,
  });
  const dragStateRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: NormalizedCropRect;
  }>({
    mode: null,
    startX: 0,
    startY: 0,
    startCrop: { x: 0.1, y: 0.34, width: 0.8, height: 0.24 },
  });

  // OCR & Solver states
  const [viewStage, setViewStage] = useState<'capture' | 'result'>('capture');
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress>({ status: '', progress: 0 });
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [editableExpr, setEditableExpr] = useState<string>('');

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => {
        try {
          tr.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCameraStream = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t.cameraUnavailable);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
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
      const [track] = stream.getVideoTracks();
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as MediaTrackCapabilities & {
          torch?: boolean;
        };
        setTorchSupported(Boolean(caps.torch));
      }
    } catch {
      setCameraError(t.cameraUnavailable);
    }
  }, [stopCameraStream, t.cameraUnavailable]);

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      return;
    }
    if (viewStage === 'capture' && sourceMode === 'camera') {
      startCameraStream();
    } else {
      stopCameraStream();
    }
    return () => {
      stopCameraStream();
    };
  }, [open, viewStage, sourceMode, startCameraStream, stopCameraStream]);

  // Clean up object URLs on unmount/change
  useEffect(() => {
    return () => {
      if (uploadedImageUrl) {
        URL.revokeObjectURL(uploadedImageUrl);
      }
    };
  }, [uploadedImageUrl]);

  const toggleTorch = async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const [track] = stream.getVideoTracks();
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleGalleryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedImageUrl) URL.revokeObjectURL(uploadedImageUrl);
    const url = URL.createObjectURL(file);
    setUploadedImageUrl(url);
    setSourceMode('image');
    setViewStage('capture');
    setCameraError(null);
    e.target.value = '';
  };

  // Pointer crop box interaction (works cleanly with touch & mouse)
  const beginDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st.mode || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - st.startX) / rect.width;
    const dy = (e.clientY - st.startY) / rect.height;
    const minW = 0.16;
    const minH = 0.10;
    const sc = st.startCrop;

    let nx = sc.x;
    let ny = sc.y;
    let nw = sc.width;
    let nh = sc.height;

    if (st.mode === 'move') {
      nx = Math.max(0, Math.min(1 - sc.width, sc.x + dx));
      ny = Math.max(0, Math.min(1 - sc.height, sc.y + dy));
    } else {
      if (st.mode.includes('w')) {
        const right = sc.x + sc.width;
        nx = Math.max(0, Math.min(right - minW, sc.x + dx));
        nw = right - nx;
      }
      if (st.mode.includes('e')) {
        nw = Math.max(minW, Math.min(1 - sc.x, sc.width + dx));
      }
      if (st.mode.includes('n')) {
        const bottom = sc.y + sc.height;
        ny = Math.max(0, Math.min(bottom - minH, sc.y + dy));
        nh = bottom - ny;
      }
      if (st.mode.includes('s')) {
        nh = Math.max(minH, Math.min(1 - sc.y, sc.height + dy));
      }
    }

    setCrop({ x: nx, y: ny, width: nw, height: nh });
  };

  const endDrag = () => {
    dragStateRef.current.mode = null;
  };

  /**
   * Maps the visual crop box inside the object-cover / object-contain stage
   * to accurate source pixel coordinates on the video or uploaded image.
   */
  const computeEffectiveSourceCrop = (
    mediaEl: HTMLVideoElement | HTMLImageElement,
  ): NormalizedCropRect => {
    const stage = stageRef.current;
    if (!stage) return crop;

    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const natW =
      mediaEl instanceof HTMLVideoElement ? mediaEl.videoWidth : mediaEl.naturalWidth;
    const natH =
      mediaEl instanceof HTMLVideoElement ? mediaEl.videoHeight : mediaEl.naturalHeight;

    if (!stageW || !stageH || !natW || !natH) return crop;

    // Both video and uploaded image use object-contain inside stage so the entire frame is visible & unclipped
    const scale = Math.min(stageW / natW, stageH / natH);
    const drawnW = natW * scale;
    const drawnH = natH * scale;
    const offsetX = (stageW - drawnW) / 2;
    const offsetY = (stageH - drawnH) / 2;

    const cropPxX = crop.x * stageW - offsetX;
    const cropPxY = crop.y * stageH - offsetY;
    const cropPxW = crop.width * stageW;
    const cropPxH = crop.height * stageH;

    const sx = Math.max(0, Math.min(1, cropPxX / drawnW));
    const sy = Math.max(0, Math.min(1, cropPxY / drawnH));
    const sw = Math.max(0.05, Math.min(1 - sx, cropPxW / drawnW));
    const sh = Math.max(0.05, Math.min(1 - sy, cropPxH / drawnH));

    return { x: sx, y: sy, width: sw, height: sh };
  };

  const handleCaptureAndSolve = async () => {
    const mediaEl =
      sourceMode === 'camera' ? videoRef.current : imageRef.current;
    if (!mediaEl) return;

    const ready =
      mediaEl instanceof HTMLVideoElement
        ? mediaEl.videoWidth > 0 && mediaEl.videoHeight > 0
        : mediaEl.naturalWidth > 0 && mediaEl.naturalHeight > 0;

    if (!ready) return;

    setIsProcessing(true);
    setOcrProgress({ status: 'preprocessing', progress: 0.08 });

    try {
      const effectiveCrop = computeEffectiveSourceCrop(mediaEl);
      const preprocessed = preprocessMathImage(mediaEl, effectiveCrop);
      setProcessedPreviewUrl(preprocessed.previewDataUrl);

      const ocrRes = await recognizeMathFromCanvas(preprocessed.canvas, (p) => {
        setOcrProgress(p);
      });

      setOcrConfidence(Math.round(ocrRes.confidence));
      setEditableExpr(ocrRes.sanitized);
      setViewStage('result');
    } catch {
      setEditableExpr('');
      setViewStage('result');
    } finally {
      setIsProcessing(false);
    }
  };

  const solveOutcome = useMemo(
    () => solveMathExpression(editableExpr, lang),
    [editableExpr, lang],
  );

  const previewLatex = useMemo(
    () => expressionToLatex(editableExpr),
    [editableExpr],
  );

  const insertHelperChar = (ch: string) => {
    setEditableExpr((prev) => prev + ch);
  };

  const handleResetToCapture = () => {
    setViewStage('capture');
    setProcessedPreviewUrl(null);
    setOcrConfidence(null);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.scannerTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-0 sm:p-4 overflow-y-auto"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-2xl flex flex-col sm:rounded-3xl bg-white dark:bg-[#09152b] border-0 sm:border border-slate-200 dark:border-sky-400/25 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-sky-400/15 bg-slate-50/90 dark:bg-slate-900/80 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
              <ScanLine className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="truncate">{t.scannerTitle}</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t.scannerSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
          {viewStage === 'capture' ? (
            <>
              {/* Viewfinder / Image Cropper Stage */}
              <div
                ref={stageRef}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="relative w-full h-[52vh] min-h-[300px] max-h-[460px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-700/60 select-none touch-none flex items-center justify-center"
              >
                {sourceMode === 'camera' && !cameraError && (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full h-full object-contain pointer-events-none"
                  />
                )}

                {sourceMode === 'image' && uploadedImageUrl && (
                  <img
                    ref={imageRef}
                    src={uploadedImageUrl}
                    alt="Uploaded math problem"
                    className="w-full h-full object-contain pointer-events-none"
                  />
                )}

                {sourceMode === 'camera' && cameraError && (
                  <div className="px-6 text-center space-y-4 max-w-sm">
                    <Camera className="w-10 h-10 text-sky-400 mx-auto opacity-80" />
                    <p className="text-sm text-slate-200 leading-relaxed">{cameraError}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>{t.uploadPhoto}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditableExpr('2x + 5 = 15');
                          setViewStage('result');
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-white/10 cursor-pointer"
                      >
                        {lang === 'ar' ? 'إدخال يدوي' : 'Type Equation'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Draggable & Resizable Focus Crop Overlay */}
                {(sourceMode === 'image' || !cameraError) && (
                  <>
                    {/* Outer shadow mask around crop box */}
                    <div
                      onPointerDown={(e) => beginDrag('move', e)}
                      style={{
                        left: `${crop.x * 100}%`,
                        top: `${crop.y * 100}%`,
                        width: `${crop.width * 100}%`,
                        height: `${crop.height * 100}%`,
                        boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.62)',
                      }}
                      className="absolute border-2 border-sky-400 rounded-xl cursor-move transition-none"
                    >
                      {/* Corner resize handles (44px hitboxes for effortless touch) */}
                      <div
                        onPointerDown={(e) => beginDrag('nw', e)}
                        className="absolute -top-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize"
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-white shadow" />
                      </div>
                      <div
                        onPointerDown={(e) => beginDrag('ne', e)}
                        className="absolute -top-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize"
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-white shadow" />
                      </div>
                      <div
                        onPointerDown={(e) => beginDrag('sw', e)}
                        className="absolute -bottom-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize"
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-white shadow" />
                      </div>
                      <div
                        onPointerDown={(e) => beginDrag('se', e)}
                        className="absolute -bottom-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize"
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-sky-400 border-2 border-white shadow" />
                      </div>
                    </div>

                    {/* Top guide hint inside viewfinder */}
                    <div className="pointer-events-none absolute top-3 inset-x-3 text-center">
                      <span className="inline-block px-3 py-1 rounded-lg bg-slate-950/75 text-slate-100 text-xs backdrop-blur-sm">
                        {t.alignHint}
                      </span>
                    </div>
                  </>
                )}

                {/* OCR Local Progress Overlay */}
                {isProcessing && (
                  <div className="absolute inset-0 z-20 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
                    <ScanLine className="w-9 h-9 text-sky-400 animate-pulse mb-3" />
                    <p className="text-sm font-semibold text-white mb-3">
                      {t.recognizingText}
                    </p>
                    <div className="w-full max-w-xs h-2.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-sky-400 to-blue-500 transition-all duration-150"
                        style={{ width: `${Math.max(8, Math.round(ocrProgress.progress * 100))}%` }}
                      />
                    </div>
                    <span className="mt-2 font-mono text-xs text-sky-300 tabular-nums">
                      {Math.round(ocrProgress.progress * 100)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Camera Controls Toolbar (max 4 buttons per row) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[46px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="truncate">{t.uploadPhoto}</span>
                </button>

                {sourceMode === 'image' ? (
                  <button
                    type="button"
                    onClick={() => setSourceMode('camera')}
                    className="min-h-[46px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="truncate">{t.photoMath}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    disabled={!torchSupported}
                    className="min-h-[46px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                  >
                    {torchOn ? (
                      <FlashlightOff className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <Flashlight className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                    <span className="truncate">{torchOn ? t.torchOn : t.torchOff}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCaptureAndSolve}
                  disabled={isProcessing || (sourceMode === 'camera' && Boolean(cameraError))}
                  className="col-span-2 min-h-[46px] px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-sm font-bold shadow-md shadow-sky-600/25 inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{t.captureAndSolve}</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleGalleryUpload}
                className="hidden"
              />
            </>
          ) : (
            /* Result, Editable Verification & Step-by-Step Solution Stage */
            <div className="space-y-4">
              {/* Preprocessed Scan Preview & Confidence */}
              {processedPreviewUrl && (
                <div className="rounded-xl p-3 bg-slate-100/90 dark:bg-slate-900/75 border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-center gap-3">
                  <img
                    src={processedPreviewUrl}
                    alt={t.preprocessedPreview}
                    className="max-h-20 w-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white object-contain"
                  />
                  <div className="flex-1 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2 w-full">
                    <span>{t.preprocessedPreview}</span>
                    {ocrConfidence !== null && (
                      <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300 font-semibold">
                        {t.confidenceLabel}: {ocrConfidence}%
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* KaTeX Typeset Preview + Inline Editable Verification Bar */}
              <div className="rounded-2xl p-4 bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-sky-400/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="ocr-editable-math"
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {t.editEquationLabel}
                  </label>
                </div>

                {/* Live KaTeX Rendered Formula */}
                <div className="min-h-[3.25rem] px-3 py-2 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-white/8 flex items-center justify-center text-xl text-slate-900 dark:text-white">
                  {previewLatex ? (
                    <KatexBlock latex={previewLatex} displayMode={false} />
                  ) : (
                    <span className="text-sm text-slate-400">...</span>
                  )}
                </div>

                {/* Inline Editable Text Input (>=16px prevents iOS zoom, strictly LTR) */}
                <input
                  id="ocr-editable-math"
                  type="text"
                  dir="ltr"
                  value={editableExpr}
                  onChange={(e) => setEditableExpr(e.target.value)}
                  placeholder="e.g. 2x + 5 = 15"
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl font-mono text-base bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-sky-400/35 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />

                {/* Quick math symbol insertion helpers (4 per row) */}
                <div dir="ltr" className="grid grid-cols-4 gap-1.5">
                  {['x', '=', '^', 'sqrt('].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => insertHelperChar(sym)}
                      className="min-h-[44px] rounded-lg font-mono text-sm font-semibold bg-white hover:bg-sky-50 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-sky-300 border border-slate-200 dark:border-white/10 cursor-pointer"
                    >
                      {sym === 'sqrt(' ? '√(' : sym}
                    </button>
                  ))}
                </div>
              </div>

              {/* Solution & Steps Card */}
              {solveOutcome.ok ? (
                <div className="rounded-2xl p-4 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-sky-400/25 space-y-4">
                  {/* Final Answer */}
                  <div className="pb-3 border-b border-slate-200 dark:border-slate-700/60">
                    <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                      {t.finalAnswerLabel}
                    </span>
                    <div className="mt-1.5 text-2xl font-bold text-slate-950 dark:text-white">
                      <KatexBlock latex={solveOutcome.resultLatex} />
                    </div>
                  </div>

                  {/* Step-by-step Derivation */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {t.stepByStepTitle}
                    </h3>
                    <ol className="space-y-2">
                      {solveOutcome.steps.map((step, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl p-3 bg-slate-50 dark:bg-slate-800/55 border border-slate-200/70 dark:border-white/8 space-y-1.5"
                        >
                          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                            <span className="font-mono text-sky-600 dark:text-sky-400">
                              {idx + 1}.
                            </span>
                            <span>{step.title}</span>
                          </div>
                          <div className="text-base text-slate-900 dark:text-slate-100">
                            <KatexBlock latex={step.latex} />
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl p-4 bg-rose-500/10 border border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
                  {solveOutcome.errorMessage}
                </div>
              )}

              {/* Bottom Actions */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResetToCapture}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 border border-slate-200 dark:border-white/10 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>{t.rescanBtn}</span>
                </button>

                <button
                  type="button"
                  disabled={!solveOutcome.ok || !solveOutcome.transferValue}
                  onClick={() => {
                    if (solveOutcome.ok && solveOutcome.transferValue) {
                      onSendToCalculator(solveOutcome.transferValue);
                      onClose();
                    }
                  }}
                  className="min-h-[48px] px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-sm font-bold shadow-md shadow-sky-600/25 inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <span>{t.sendToCalculator}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
