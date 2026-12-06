import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  Upload,
  Crop,
  RotateCw,
  RotateCcw,
  Sparkles,
  PenTool,
  QrCode,
  FileText,
  Layers,
  Scissors,
  Minimize2,
  Unlock,
  Download,
  Save,
  Trash2,
  Check,
  X,
  Grid,
  ArrowLeft,
  ArrowRight,
  Copy,
  RefreshCw,
  ExternalLink,
  Link2,
  Lock,
  Image as ImageIcon,
  ScanText,
  FlipHorizontal,
  FlipVertical
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  SavedSignaturePreset,
  ScannerFilterPreset,
  ScannerMode,
  ScannerPoint,
  UVLDocument
} from '../../types';
import {
  applyScannerFilterToDataUrl,
  buildPdfBytesFromImages,
  cleanOcrTextWithGemini,
  composeIdCardDataUrl,
  compressPdfFile,
  decodeQrFromDataUrl,
  decodeQrFromImageData,
  detectDocumentEdgesDataUrl,
  extractTextFromImage,
  fileToDataUrl,
  mergePdfBytes,
  parsePageRange,
  pdfToImageDataUrls,
  processSignatureDataUrl,
  rotateDataUrl90,
  signExistingPdfBytes,
  splitBookSpreadDataUrl,
  splitPdfBytes,
  stampSignatureOnDataUrl,
  unlockPdfWithPassword,
  warpPerspectiveDataUrl,
  dataUrlToBytes
} from '../../lib/docScannerEngine';
import { retrieveDocumentBlob } from '../../lib/documentStorage';
import { hasDangerousScheme, isSafePublicHttpUrl, normalizeHttpUrl } from '../../lib/linklyEngine';
import { sound } from '../../utils/sound';

interface DocScannerStudioProps {
  isOpen: boolean;
  onClose: () => void;
  initialDocument?: UVLDocument | null;
  onSendUrlToLinkly?: (url: string) => void;
}

interface StudioPage {
  id: string;
  originalDataUrl: string;
  processedDataUrl: string;
  filter: ScannerFilterPreset;
  intensity: number;
  brightness: number;
  contrast: number;
  width: number;
  height: number;
  ocrText?: string;
}

type StudioToolTab = 'enhance' | 'crop' | 'sign' | 'ocr' | 'qr' | 'pdf_tools';
type PdfUtilityTab = 'merge' | 'split' | 'compress' | 'pdf_to_jpg' | 'unlock';

const FILTER_PRESETS: Array<{ id: ScannerFilterPreset; label: string; desc: string }> = [
  { id: 'original', label: 'Original', desc: 'Unfiltered raw scan' },
  { id: 'magic_color', label: 'Magic Color', desc: 'White paper normalization + crisp ink' },
  { id: 'color_1', label: 'Color+', desc: 'Balanced illumination & chroma boost' },
  { id: 'bw', label: 'B&W Otsu', desc: 'Crisp binary global threshold' },
  { id: 'bw2', label: 'B&W Adaptive', desc: 'Shadow-removing integral threshold' },
  { id: 'grayscale', label: 'Grayscale', desc: 'High-contrast clean luminance' },
  { id: 'high_contrast', label: 'Hi-Contrast', desc: 'Punchy S-curve clarity' },
  { id: 'eco', label: 'Eco Print', desc: 'Toner-saver soft ink preset' },
  { id: 'vintage', label: 'Vintage', desc: 'Warm archival sepia tone' }
];

const SAVED_SIGNATURES_KEY = 'UVL_SAVED_SIGNATURES_V1';

const DEFAULT_QUAD: [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint] = [
  { x: 0.05, y: 0.05 },
  { x: 0.95, y: 0.05 },
  { x: 0.95, y: 0.95 },
  { x: 0.05, y: 0.95 }
];

function measureImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1200, height: img.naturalHeight || 1600 });
    img.onerror = () => resolve({ width: 1200, height: 1600 });
    img.src = dataUrl;
  });
}

function downloadUint8Array(bytes: Uint8Array, filename: string, mime: string = 'application/pdf') {
  const blob = new Blob([bytes.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadDataUrlFile(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const DocScannerStudio: React.FC<DocScannerStudioProps> = ({
  isOpen,
  onClose,
  initialDocument,
  onSendUrlToLinkly
}) => {
  const { documents, uploadDocument, uploadDocumentVersion, updateDocument } = useWorkspace();

  // Studio Core State
  const [scanMode, setScanMode] = useState<ScannerMode>('document');
  const [toolTab, setToolTab] = useState<StudioToolTab>('enhance');
  const [pages, setPages] = useState<StudioPage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  // Camera State
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showGridOverlay, setShowGridOverlay] = useState<boolean>(true);
  const [levelTiltDeg, setLevelTiltDeg] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // ID Card Double-Sided Capture State
  const [idFrontDataUrl, setIdFrontDataUrl] = useState<string | null>(null);
  const [idBackDataUrl, setIdBackDataUrl] = useState<string | null>(null);
  const [idCaptureTarget, setIdCaptureTarget] = useState<'front' | 'back'>('front');

  // Quad Crop State
  const [cropQuad, setCropQuad] = useState<[ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint]>(DEFAULT_QUAD);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);
  const cropStageRef = useRef<HTMLDivElement | null>(null);

  // Save / Export PDF Metadata
  const [docTitle, setDocTitle] = useState<string>('Scanned Document');
  const [docFolder, setDocFolder] = useState<string>('Scanned Docs');
  const [docDesc, setDocDesc] = useState<string>('');
  const [pdfPageSize, setPdfPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [pdfEncryptPassword, setPdfEncryptPassword] = useState<string>('');

  // Existing PDF Bytes (retained when loading UVL doc or PDF for lossless vector signing/tools)
  const [sourcePdfBytes, setSourcePdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfPasswordRetryFile, setPdfPasswordRetryFile] = useState<{ file: File; bytes: ArrayBuffer } | null>(null);
  const [pdfUnlockInput, setPdfUnlockInput] = useState<string>('');

  // OCR State
  const [ocrText, setOcrText] = useState<string>('');
  const [ocrLanguage, setOcrLanguage] = useState<string>('eng');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);

  // QR Scanner State
  const [qrResult, setQrResult] = useState<string>('');
  const [qrLiveScanning, setQrLiveScanning] = useState<boolean>(false);

  // Signature & Stamp Studio State
  const [savedSignatures, setSavedSignatures] = useState<SavedSignaturePreset[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_SIGNATURES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeSigDataUrl, setActiveSigDataUrl] = useState<string | null>(null);
  const [sigInkColor, setSigInkColor] = useState<[number, number, number] | null>([17, 24, 39]);
  const [sigBgThreshold, setSigBgThreshold] = useState<number>(190);
  const [sigFlipH, setSigFlipH] = useState<boolean>(false);
  const [sigFlipV, setSigFlipV] = useState<boolean>(false);
  const [sigRawUpload, setSigRawUpload] = useState<string | null>(null);
  const [sigLabelInput, setSigLabelInput] = useState<string>('My Signature');
  const [sigPlacement, setSigPlacement] = useState({
    normX: 0.62,
    normY: 0.78,
    normWidth: 0.28,
    normHeight: 0.1,
    opacity: 0.95
  });
  const sigDrawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingSigRef = useRef<boolean>(false);

  // PDF Toolkit Utilities State
  const [pdfUtilTab, setPdfUtilTab] = useState<PdfUtilityTab>('merge');
  const [mergeInputs, setMergeInputs] = useState<Array<{ id: string; name: string; bytes: ArrayBuffer }>>([]);
  const [splitTargetBytes, setSplitTargetBytes] = useState<ArrayBuffer | null>(null);
  const [splitTotalPages, setSplitTotalPages] = useState<number>(0);
  const [splitRangeExpr, setSplitRangeExpr] = useState<string>('1');
  const [compressLevel, setCompressLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [compressTargetBytes, setCompressTargetBytes] = useState<ArrayBuffer | null>(null);
  const [compressReport, setCompressReport] = useState<{
    originalSize: number;
    compressedSize: number;
    savingsPercent: number;
  } | null>(null);
  const [jpgExports, setJpgExports] = useState<Array<{ pageNumber: number; dataUrl: string }>>([]);
  const [unlockTargetBytes, setUnlockTargetBytes] = useState<ArrayBuffer | null>(null);
  const [unlockPasscode, setUnlockPasscode] = useState<string>('');

  const activePage = pages[activePageIndex] || null;

  // Persist saved signatures to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SIGNATURES_KEY, JSON.stringify(savedSignatures));
    } catch {}
  }, [savedSignatures]);

  // Device Orientation listener for camera spirit level
  useEffect(() => {
    if (!cameraOpen || typeof window === 'undefined') return;
    const onOrient = (ev: DeviceOrientationEvent) => {
      if (typeof ev.gamma === 'number') {
        setLevelTiltDeg(Math.max(-45, Math.min(45, Math.round(ev.gamma))));
      }
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [cameraOpen]);

  const stopCamera = useCallback(() => {
    setQrLiveScanning(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  // Cleanup camera when modal closes
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, stopCamera]);

  // Hydrate initial UVL Document into Studio when opened from an existing PDF
  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setStatusMessage('');

    if (!initialDocument) {
      setSourcePdfBytes(null);
      setDocTitle(`Scan ${new Date().toLocaleDateString()}`);
      setDocFolder('Scanned Docs');
      setDocDesc('');
      return;
    }

    let cancelled = false;
    (async () => {
      setIsBusy(true);
      setDocTitle(initialDocument.name);
      setDocFolder(initialDocument.folder || 'General');
      setDocDesc(initialDocument.description || '');
      if (initialDocument.ocrText) {
        setOcrText(initialDocument.ocrText);
      }

      try {
        const blob = await retrieveDocumentBlob(initialDocument.storagePath);
        if (!blob || cancelled) {
          setErrorMessage('Could not load original PDF binary from storage.');
          setIsBusy(false);
          return;
        }
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;
        setSourcePdfBytes(buffer);
        setSplitTargetBytes(buffer);
        setCompressTargetBytes(buffer);
        setSplitTotalPages(initialDocument.totalPages || 1);
        setSplitRangeExpr(initialDocument.totalPages > 1 ? `1-${initialDocument.totalPages}` : '1');

        const rendered = await pdfToImageDataUrls(buffer, { scale: 1.35, maxPages: 25 });
        if (cancelled) return;
        const loadedPages: StudioPage[] = rendered.map((r, i) => ({
          id: `pg_init_${Date.now()}_${i}`,
          originalDataUrl: r.dataUrl,
          processedDataUrl: r.dataUrl,
          filter: 'original',
          intensity: 1,
          brightness: 0,
          contrast: 0,
          width: r.width,
          height: r.height
        }));
        setPages(loadedPages);
        setActivePageIndex(0);
        setStatusMessage(`Loaded ${loadedPages.length} page(s) from "${initialDocument.name}"`);
      } catch (err: any) {
        if (!cancelled) {
          setErrorMessage(err?.message || 'Failed to render initial PDF pages.');
        }
      } finally {
        if (!cancelled) setIsBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialDocument]);

  const startCamera = useCallback(async (enableLiveQr: boolean = false) => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API unavailable in this browser/context. Use image/PDF upload instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setQrLiveScanning(enableLiveQr);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err: any) {
      setCameraError(err?.message || 'Camera access denied. Check browser permissions or upload files.');
    }
  }, []);

  // Continuous QR frame scanner while camera + qrLiveScanning is active
  useEffect(() => {
    if (!cameraOpen || !qrLiveScanning) return;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(960, video.videoWidth);
      canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = decodeQrFromImageData(imgData.data, imgData.width, imgData.height);
      if (decoded?.text) {
        sound.patchStamp();
        setQrResult(decoded.text);
        setToolTab('qr');
        setStatusMessage('QR Code decoded from live camera!');
        stopCamera();
      }
    }, 380);
    return () => window.clearInterval(timer);
  }, [cameraOpen, qrLiveScanning, stopCamera]);

  const appendProcessedPage = useCallback(
    async (
      rawDataUrl: string,
      preset: ScannerFilterPreset = 'magic_color',
      autoDetectCrop: boolean = false
    ) => {
      let workingUrl = rawDataUrl;
      const dims = await measureImageDimensions(workingUrl);
      const filteredUrl =
        preset === 'original'
          ? workingUrl
          : await applyScannerFilterToDataUrl(workingUrl, preset, { intensity: 1 });

      const newPage: StudioPage = {
        id: `pg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        originalDataUrl: workingUrl,
        processedDataUrl: filteredUrl,
        filter: preset,
        intensity: 1,
        brightness: 0,
        contrast: 0,
        width: dims.width,
        height: dims.height
      };

      setPages(prev => {
        const next = [...prev, newPage];
        setActivePageIndex(next.length - 1);
        return next;
      });

      if (autoDetectCrop) {
        try {
          const detected = await detectDocumentEdgesDataUrl(workingUrl);
          setCropQuad(detected);
        } catch {
          setCropQuad(DEFAULT_QUAD);
        }
      }
    },
    []
  );

  const handleIngestImageDataUrl = useCallback(
    async (dataUrl: string) => {
      setErrorMessage(null);
      if (scanMode === 'qr') {
        setIsBusy(true);
        try {
          const decoded = await decodeQrFromDataUrl(dataUrl);
          if (decoded?.text) {
            sound.patchStamp();
            setQrResult(decoded.text);
            setToolTab('qr');
            setStatusMessage('QR Code decoded successfully.');
          } else {
            setErrorMessage('No readable QR code found in this image. Try closer framing.');
          }
        } finally {
          setIsBusy(false);
        }
        return;
      }

      if (scanMode === 'ocr') {
        setToolTab('ocr');
        await appendProcessedPage(dataUrl, 'magic_color', false);
        setIsBusy(true);
        setOcrProgress(5);
        try {
          const enhanced = await applyScannerFilterToDataUrl(dataUrl, 'bw2', { intensity: 1 });
          const res = await extractTextFromImage(enhanced, {
            lang: ocrLanguage,
            onProgress: pct => setOcrProgress(pct)
          });
          setOcrText(prev => (prev ? `${prev}\n\n${res.text}` : res.text));
          setOcrConfidence(res.confidence);
          setStatusMessage(`OCR completed (${res.confidence}% confidence)`);
        } catch (err: any) {
          setErrorMessage(err?.message || 'OCR extraction failed.');
        } finally {
          setIsBusy(false);
        }
        return;
      }

      if (scanMode === 'id_card') {
        if (idCaptureTarget === 'front' || !idFrontDataUrl) {
          setIdFrontDataUrl(dataUrl);
          setIdCaptureTarget('back');
          setStatusMessage('ID Front captured. Now capture or upload the Back side.');
        } else {
          setIdBackDataUrl(dataUrl);
          setIsBusy(true);
          try {
            const combined = await composeIdCardDataUrl(idFrontDataUrl, dataUrl);
            await appendProcessedPage(combined, 'color_1', false);
            setStatusMessage('ID Card Front & Back composed onto A4 sheet!');
          } finally {
            setIsBusy(false);
          }
        }
        return;
      }

      if (scanMode === 'book') {
        setIsBusy(true);
        try {
          const [leftUrl, rightUrl] = await splitBookSpreadDataUrl(dataUrl);
          await appendProcessedPage(leftUrl, 'magic_color', false);
          await appendProcessedPage(rightUrl, 'magic_color', false);
          setStatusMessage('Book spread split into Left & Right scan pages.');
        } finally {
          setIsBusy(false);
        }
        return;
      }

      if (scanMode === 'photo') {
        await appendProcessedPage(dataUrl, 'original', true);
        setToolTab('enhance');
        return;
      }

      // Default: document mode
      await appendProcessedPage(dataUrl, 'magic_color', true);
      setToolTab('crop');
      setStatusMessage('Edge corners detected! Adjust quad handles or Apply Perspective Warp.');
    },
    [scanMode, idCaptureTarget, idFrontDataUrl, ocrLanguage, appendProcessedPage]
  );

  const handleCaptureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    sound.click();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    await handleIngestImageDataUrl(dataUrl);
    if (scanMode !== 'id_card' || idBackDataUrl) {
      stopCamera();
    }
  };

  const handleFileUpload = async (fileList: FileList | null, password?: string) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);
    setIsBusy(true);

    try {
      for (const file of Array.from(fileList)) {
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          const bytes = await file.arrayBuffer();
          try {
            const rendered = await pdfToImageDataUrls(bytes, { scale: 1.4, maxPages: 30, password });
            setSourcePdfBytes(bytes);
            setSplitTargetBytes(bytes);
            setCompressTargetBytes(bytes);
            setSplitTotalPages(rendered.length);
            setSplitRangeExpr(rendered.length > 1 ? `1-${rendered.length}` : '1');
            for (const pg of rendered) {
              await appendProcessedPage(pg.dataUrl, 'original', false);
            }
            if (!docTitle || docTitle.startsWith('Scan ')) {
              setDocTitle(file.name.replace(/\.pdf$/i, ''));
            }
            setPdfPasswordRetryFile(null);
            setPdfUnlockInput('');
            setStatusMessage(`Imported ${rendered.length} page(s) from ${file.name}`);
          } catch (pdfErr: any) {
            if (/password/i.test(String(pdfErr?.name || pdfErr?.message))) {
              setPdfPasswordRetryFile({ file, bytes });
              setErrorMessage(`"${file.name}" is encrypted. Enter its authorized passcode to import.`);
            } else {
              throw pdfErr;
            }
          }
        } else if (file.type.startsWith('image/')) {
          const dataUrl = await fileToDataUrl(file);
          await handleIngestImageDataUrl(dataUrl);
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to import file(s).');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRetryEncryptedPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfPasswordRetryFile || !pdfUnlockInput.trim()) return;
    const targetFile = pdfPasswordRetryFile.file;
    await handleFileUpload(
      (() => {
        const dt = new DataTransfer();
        dt.items.add(targetFile);
        return dt.files;
      })(),
      pdfUnlockInput.trim()
    );
  };

  // Apply filter preset & tuning to active page (or all pages)
  const updateActivePageFilter = async (
    nextFilter: ScannerFilterPreset,
    nextIntensity: number,
    nextBrightness: number,
    nextContrast: number,
    applyAll: boolean = false
  ) => {
    if (pages.length === 0) return;
    setIsBusy(true);
    try {
      if (applyAll) {
        const updatedPages = await Promise.all(
          pages.map(async pg => {
            const processedDataUrl =
              nextFilter === 'original' && nextBrightness === 0 && nextContrast === 0
                ? pg.originalDataUrl
                : await applyScannerFilterToDataUrl(pg.originalDataUrl, nextFilter, {
                    intensity: nextIntensity,
                    brightness: nextBrightness,
                    contrast: nextContrast
                  });
            return {
              ...pg,
              processedDataUrl,
              filter: nextFilter,
              intensity: nextIntensity,
              brightness: nextBrightness,
              contrast: nextContrast
            };
          })
        );
        setPages(updatedPages);
        setStatusMessage(`Applied "${nextFilter}" filter to all ${updatedPages.length} pages.`);
      } else if (activePage) {
        const processedDataUrl =
          nextFilter === 'original' && nextBrightness === 0 && nextContrast === 0
            ? activePage.originalDataUrl
            : await applyScannerFilterToDataUrl(activePage.originalDataUrl, nextFilter, {
                intensity: nextIntensity,
                brightness: nextBrightness,
                contrast: nextContrast
              });
        setPages(prev =>
          prev.map((pg, idx) =>
            idx === activePageIndex
              ? {
                  ...pg,
                  processedDataUrl,
                  filter: nextFilter,
                  intensity: nextIntensity,
                  brightness: nextBrightness,
                  contrast: nextContrast
                }
              : pg
          )
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Filter processing failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Quad Crop Pointer Dragging Handlers
  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCornerIdx === null || !cropStageRef.current) return;
    const rect = cropStageRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / Math.max(1, rect.height)));
    setCropQuad(prev => {
      const next = [...prev] as [ScannerPoint, ScannerPoint, ScannerPoint, ScannerPoint];
      next[draggingCornerIdx] = { x: nx, y: ny };
      return next;
    });
  };

  const handleApplyPerspectiveWarp = async () => {
    if (!activePage) return;
    setIsBusy(true);
    try {
      const warped = await warpPerspectiveDataUrl(activePage.originalDataUrl, cropQuad);
      const reFiltered =
        activePage.filter === 'original' && activePage.brightness === 0 && activePage.contrast === 0
          ? warped.dataUrl
          : await applyScannerFilterToDataUrl(warped.dataUrl, activePage.filter, {
              intensity: activePage.intensity,
              brightness: activePage.brightness,
              contrast: activePage.contrast
            });

      setPages(prev =>
        prev.map((pg, idx) =>
          idx === activePageIndex
            ? {
                ...pg,
                originalDataUrl: warped.dataUrl,
                processedDataUrl: reFiltered,
                width: warped.width,
                height: warped.height
              }
            : pg
        )
      );
      setCropQuad(DEFAULT_QUAD);
      setToolTab('enhance');
      sound.patchStamp();
      setStatusMessage('Perspective dewarped & straightened!');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Perspective warp failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRotateActivePage = async (clockwise: boolean) => {
    if (!activePage) return;
    setIsBusy(true);
    try {
      const rotatedOrig = await rotateDataUrl90(activePage.originalDataUrl, clockwise);
      const rotatedProc = await rotateDataUrl90(activePage.processedDataUrl, clockwise);
      setPages(prev =>
        prev.map((pg, idx) =>
          idx === activePageIndex
            ? {
                ...pg,
                originalDataUrl: rotatedOrig,
                processedDataUrl: rotatedProc,
                width: pg.height,
                height: pg.width
              }
            : pg
        )
      );
      sound.click();
    } finally {
      setIsBusy(false);
    }
  };

  // Signature Draw Pad Handlers
  const getSigPadCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigDrawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height
    };
  };

  const handleSigPadDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigDrawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    isDrawingSigRef.current = true;
    const pt = getSigPadCoords(e);
    ctx.strokeStyle = sigInkColor
      ? `rgb(${sigInkColor[0]}, ${sigInkColor[1]}, ${sigInkColor[2]})`
      : '#111827';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleSigPadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingSigRef.current || !sigDrawCanvasRef.current) return;
    const ctx = sigDrawCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getSigPadCoords(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigPadUp = () => {
    if (!isDrawingSigRef.current || !sigDrawCanvasRef.current) return;
    isDrawingSigRef.current = false;
    setActiveSigDataUrl(sigDrawCanvasRef.current.toDataURL('image/png'));
  };

  const handleClearSigPad = () => {
    const canvas = sigDrawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setActiveSigDataUrl(null);
  };

  const reprocessUploadedSig = async (
    rawUrl: string,
    threshold: number,
    ink: [number, number, number] | null,
    flipH: boolean,
    flipV: boolean
  ) => {
    const processed = await processSignatureDataUrl(rawUrl, {
      threshold,
      inkColor: ink,
      flipH,
      flipV
    });
    setActiveSigDataUrl(processed);
  };

  const handleSaveSignaturePreset = () => {
    if (!activeSigDataUrl) return;
    const preset: SavedSignaturePreset = {
      id: `sig_${Date.now()}`,
      name: sigLabelInput.trim() || `Signature ${savedSignatures.length + 1}`,
      dataUrl: activeSigDataUrl,
      createdAt: new Date().toISOString()
    };
    setSavedSignatures(prev => [preset, ...prev]);
    sound.patchStamp();
    setStatusMessage(`Saved signature "${preset.name}".`);
  };

  const handleStampActivePage = async () => {
    if (!activePage || !activeSigDataUrl) return;
    setIsBusy(true);
    try {
      const stamped = await stampSignatureOnDataUrl(
        activePage.processedDataUrl,
        activeSigDataUrl,
        sigPlacement
      );
      setPages(prev =>
        prev.map((pg, idx) =>
          idx === activePageIndex
            ? { ...pg, originalDataUrl: stamped, processedDataUrl: stamped }
            : pg
        )
      );
      sound.patchStamp();
      setStatusMessage(`Stamped signature onto Page ${activePageIndex + 1}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to stamp signature.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleVectorSignPdf = async (allPages: boolean) => {
    if (!activeSigDataUrl) return;
    setIsBusy(true);
    try {
      const baseBytes: Uint8Array | ArrayBuffer =
        sourcePdfBytes ||
        (await buildPdfBytesFromImages(
          pages.map(p => ({ dataUrl: p.processedDataUrl, widthPx: p.width, heightPx: p.height })),
          { pageSize: pdfPageSize, title: docTitle }
        ));

      const { bytes: pngBytes } = dataUrlToBytes(activeSigDataUrl);
      const targetIndices = allPages
        ? Array.from({ length: Math.max(1, pages.length) }, (_, i) => i)
        : [activePageIndex];

      const signedBytes = await signExistingPdfBytes(baseBytes, {
        pngBytes,
        pageIndices: targetIndices,
        normX: sigPlacement.normX,
        normY: sigPlacement.normY,
        normWidth: sigPlacement.normWidth,
        normHeight: sigPlacement.normHeight,
        opacity: sigPlacement.opacity
      });

      const signedBuffer = signedBytes.slice().buffer;
      setSourcePdfBytes(signedBuffer);
      const rendered = await pdfToImageDataUrls(signedBuffer, { scale: 1.35, maxPages: 30 });
      setPages(
        rendered.map((r, i) => ({
          id: `pg_signed_${Date.now()}_${i}`,
          originalDataUrl: r.dataUrl,
          processedDataUrl: r.dataUrl,
          filter: 'original',
          intensity: 1,
          brightness: 0,
          contrast: 0,
          width: r.width,
          height: r.height
        }))
      );
      sound.patchStamp();
      setStatusMessage(`Vector-signed PDF ${allPages ? '(all pages)' : `(Page ${activePageIndex + 1})`}!`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Vector PDF signing failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Run OCR on Active Page
  const handleRunOcrOnActivePage = async () => {
    if (!activePage) return;
    setIsBusy(true);
    setErrorMessage(null);
    setOcrProgress(5);
    try {
      const res = await extractTextFromImage(activePage.processedDataUrl, {
        lang: ocrLanguage,
        onProgress: pct => setOcrProgress(pct)
      });
      setPages(prev =>
        prev.map((pg, idx) => (idx === activePageIndex ? { ...pg, ocrText: res.text } : pg))
      );
      setOcrText(prev =>
        prev.trim()
          ? `${prev.trim()}\n\n--- Page ${activePageIndex + 1} ---\n${res.text}`
          : res.text
      );
      setOcrConfidence(res.confidence);
      sound.patchStamp();
      setStatusMessage(`Extracted ${res.text.length} chars from Page ${activePageIndex + 1} (${res.confidence}% conf).`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'OCR recognition failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCleanOcrWithAi = async () => {
    if (!ocrText.trim()) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const cleaned = await cleanOcrTextWithGemini(ocrText);
      setOcrText(cleaned);
      sound.patchStamp();
      setStatusMessage('OCR text refined via Gemini AI.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'AI refinement failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Build / Export / Save Final PDF
  const buildFinalPdfBytes = async (): Promise<Uint8Array> => {
    if (pages.length === 0) throw new Error('Scan or import at least one page first.');
    return await buildPdfBytesFromImages(
      pages.map(p => ({ dataUrl: p.processedDataUrl, widthPx: p.width, heightPx: p.height })),
      {
        pageSize: pdfPageSize,
        title: docTitle.trim() || 'Scanned Document',
        userPassword: pdfEncryptPassword.trim() || undefined
      }
    );
  };

  const handleDownloadPdf = async () => {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const pdfBytes = await buildFinalPdfBytes();
      const safeName = (docTitle.trim() || 'Scanned_Document').replace(/[^a-zA-Z0-9_-]/g, '_');
      downloadUint8Array(pdfBytes, `${safeName}.pdf`);
      sound.patchStamp();
      setStatusMessage(
        pdfEncryptPassword.trim()
          ? `Downloaded password-encrypted "${safeName}.pdf"`
          : `Downloaded "${safeName}.pdf"`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'PDF generation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveToUvlLibrary = async (asNewVersion: boolean = false) => {
    if (pages.length === 0) return;
    if (pdfEncryptPassword.trim()) {
      setErrorMessage(
        'Cannot save an encrypted PDF into DaaS.media Library (the document viewer requires an unencrypted PDF so DocSend access controls work). Clear PDF Password or use Download PDF.'
      );
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const pdfBytes = await buildFinalPdfBytes();
      const safeName = (docTitle.trim() || 'Scanned_Document').replace(/[^a-zA-Z0-9_-]/g, '_');
      const file = new File([pdfBytes.slice().buffer], `${safeName}.pdf`, { type: 'application/pdf' });

      if (asNewVersion && initialDocument) {
        await uploadDocumentVersion(initialDocument.id, file, 'Updated via DocScanner Studio');
        if (ocrText.trim()) {
          await updateDocument(initialDocument.id, { ocrText: ocrText.trim(), sourceMode: 'scanner' });
        }
        sound.patchStamp();
        setStatusMessage(`Published new version of "${initialDocument.name}"!`);
      } else {
        await uploadDocument(
          file,
          docTitle.trim() || safeName,
          docDesc.trim(),
          docFolder.trim() || 'Scanned Docs',
          ['scanner'],
          {
            ocrText: ocrText.trim() || undefined,
            sourceMode: 'scanner'
          }
        );
        sound.patchStamp();
        setStatusMessage(`Saved "${docTitle.trim() || safeName}" to DaaS.media Documents Library!`);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save PDF to DaaS.media Library.');
    } finally {
      setIsBusy(false);
    }
  };

  // PDF Toolkit Handlers
  const handleAddMergeFromLibrary = async (doc: UVLDocument) => {
    setIsBusy(true);
    try {
      const blob = await retrieveDocumentBlob(doc.storagePath);
      if (!blob) throw new Error(`Could not load "${doc.name}" bytes.`);
      const buf = await blob.arrayBuffer();
      setMergeInputs(prev => [...prev, { id: `m_${Date.now()}_${doc.id}`, name: `${doc.name}.pdf`, bytes: buf }]);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to queue library PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunMerge = async (saveToLibrary: boolean) => {
    if (mergeInputs.length < 2) {
      setErrorMessage('Add at least 2 PDFs to merge.');
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const merged = await mergePdfBytes(mergeInputs.map(m => m.bytes));
      if (saveToLibrary) {
        const file = new File([merged.slice().buffer], `${docTitle || 'Merged_Document'}.pdf`, {
          type: 'application/pdf'
        });
        await uploadDocument(file, docTitle || 'Merged Document', 'Merged in DocScanner Studio', docFolder || 'Merged PDFs', ['merged'], {
          sourceMode: 'scanner'
        });
        setStatusMessage('Merged PDF saved to DaaS.media Documents!');
      } else {
        downloadUint8Array(merged, `${(docTitle || 'Merged_Document').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
        setStatusMessage('Merged PDF downloaded.');
      }
      sound.patchStamp();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Merge failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunSplit = async (saveToLibrary: boolean) => {
    if (!splitTargetBytes) {
      setErrorMessage('Select a PDF to split first.');
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const parsedPages = parsePageRange(splitRangeExpr, splitTotalPages || 999);
      const splitOut = await splitPdfBytes(splitTargetBytes, parsedPages);
      if (saveToLibrary) {
        const name = `${docTitle || 'Extracted_Pages'} (${splitRangeExpr})`;
        const file = new File([splitOut.slice().buffer], `split_pages.pdf`, { type: 'application/pdf' });
        await uploadDocument(file, name, `Extracted pages ${splitRangeExpr}`, docFolder || 'Scanned Docs', ['split'], {
          sourceMode: 'scanner'
        });
        setStatusMessage(`Saved extracted pages (${parsedPages.join(', ')}) to DaaS.media Documents!`);
      } else {
        downloadUint8Array(splitOut, `extracted_pages_${parsedPages.join('_')}.pdf`);
        setStatusMessage(`Extracted pages ${parsedPages.join(', ')} downloaded.`);
      }
      sound.patchStamp();
    } catch (err: any) {
      setErrorMessage(err?.message || 'PDF split failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCompress = async (saveToLibrary: boolean) => {
    const targetBytes =
      compressTargetBytes ||
      (pages.length > 0 ? (await buildFinalPdfBytes()).slice().buffer : null);
    if (!targetBytes) {
      setErrorMessage('Upload a PDF or scan pages first.');
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const res = await compressPdfFile(targetBytes, compressLevel);
      setCompressReport({
        originalSize: res.originalSize,
        compressedSize: res.compressedSize,
        savingsPercent: res.savingsPercent
      });
      if (saveToLibrary) {
        const file = new File([res.bytes.slice().buffer], `${docTitle || 'Compressed'}_compressed.pdf`, {
          type: 'application/pdf'
        });
        await uploadDocument(
          file,
          `${docTitle || 'Document'} (Compressed)`,
          `Compressed (${res.savingsPercent}% smaller)`,
          docFolder || 'Scanned Docs',
          ['compressed'],
          { sourceMode: 'scanner' }
        );
        setStatusMessage(`Compressed PDF saved (${res.savingsPercent}% smaller)!`);
      } else {
        downloadUint8Array(res.bytes, `${(docTitle || 'Document').replace(/[^a-zA-Z0-9_-]/g, '_')}_compressed.pdf`);
        setStatusMessage(`Compressed PDF downloaded (${res.savingsPercent}% smaller)!`);
      }
      sound.patchStamp();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Compression failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunUnlockPdf = async () => {
    if (!unlockTargetBytes || !unlockPasscode.trim()) {
      setErrorMessage('Provide encrypted PDF and its authorized passcode.');
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const res = await unlockPdfWithPassword(unlockTargetBytes, unlockPasscode.trim());
      downloadUint8Array(res.bytes, 'unlocked_document.pdf');
      sound.patchStamp();
      setStatusMessage(`Unlocked ${res.totalPages}-page PDF downloaded.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Invalid passcode or failed to unlock PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  if (!isOpen) return null;

  const isQrSafeHttpUrl = Boolean(qrResult && !hasDangerousScheme(qrResult) && isSafePublicHttpUrl(qrResult));

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-3xl max-w-7xl w-full h-[92vh] border border-[#E5E5E7] shadow-2xl flex flex-col overflow-hidden">
        {/* TOP HEADER BAR */}
        <div className="px-5 py-3.5 border-b border-[#E5E5E7] flex flex-wrap items-center justify-between gap-3 bg-[#F5F5F7]">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs"
              style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
            >
              DS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-black">DocScanner Studio</h2>
                <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5E5E7] text-[10px] font-mono text-[#6E6E73]">
                  Perspective • 9 Filters • Sign • OCR • PDF Toolkit
                </span>
              </div>
              <p className="text-[11px] text-[#6E6E73]">
                Scan, dewarp, enhance, e-sign, extract OCR text, merge/split/compress, and publish to DaaS.media Documents.
              </p>
            </div>
          </div>

          {/* 6 DOCSCANNER MODES */}
          <div className="flex items-center gap-1 bg-white border border-[#E5E5E7] rounded-full p-1 text-[11px] font-medium overflow-x-auto">
            {(
              [
                { id: 'document', label: 'Doc' },
                { id: 'id_card', label: 'ID Card' },
                { id: 'book', label: 'Book' },
                { id: 'photo', label: 'Photo' },
                { id: 'qr', label: 'QR Scan' },
                { id: 'ocr', label: 'OCR Text' }
              ] as Array<{ id: ScannerMode; label: string }>
            ).map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  sound.click();
                  setScanMode(m.id);
                  if (m.id === 'qr') setToolTab('qr');
                  else if (m.id === 'ocr') setToolTab('ocr');
                }}
                className="px-3 py-1 rounded-full transition-all cursor-pointer whitespace-nowrap"
                style={
                  scanMode === m.id
                    ? { backgroundColor: '#111111', color: '#FFFFFF', fontWeight: 600 }
                    : { color: '#6E6E73' }
                }
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white border border-[#E5E5E7] hover:bg-[#EBEBED] text-black cursor-pointer"
            title="Close Studio"
          >
            <X size={16} />
          </button>
        </div>

        {/* STATUS / ERROR BANNERS */}
        {(statusMessage || errorMessage || pdfPasswordRetryFile) && (
          <div className="px-5 py-2 border-b border-[#E5E5E7] bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
            {errorMessage ? (
              <span className="text-red-600 font-medium">{errorMessage}</span>
            ) : (
              <span className="text-emerald-700 font-medium">{statusMessage}</span>
            )}

            {pdfPasswordRetryFile && (
              <form onSubmit={handleRetryEncryptedPdf} className="flex items-center gap-2">
                <input
                  type="password"
                  placeholder="Enter PDF password..."
                  value={pdfUnlockInput}
                  onChange={e => setPdfUnlockInput(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[#E5E5E7] bg-[#F5F5F7] text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1 rounded-full text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  Unlock & Import
                </button>
              </form>
            )}
          </div>
        )}

        {/* MAIN 3-COLUMN WORKSPACE */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT RAIL: INPUT SOURCES & PAGE QUEUE (3 cols) */}
          <div className="lg:col-span-3 border-r border-[#E5E5E7] bg-[#F5F5F7]/60 p-4 flex flex-col gap-3 overflow-y-auto">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => (cameraOpen ? stopCamera() : startCamera(scanMode === 'qr'))}
                className="px-3 py-2 rounded-xl border border-[#E5E5E7] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                style={
                  cameraOpen
                    ? { backgroundColor: '#DC2626', color: '#FFFFFF' }
                    : { backgroundColor: '#111111', color: '#FFFFFF' }
                }
              >
                <Camera size={14} />
                <span>{cameraOpen ? 'Stop Cam' : 'Live Camera'}</span>
              </button>

              <label className="px-3 py-2 rounded-xl border border-[#E5E5E7] bg-white hover:bg-[#EBEBED] text-black text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload size={14} />
                <span>Add Files</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  className="hidden"
                  onChange={e => {
                    handleFileUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {cameraError && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                {cameraError}
              </div>
            )}

            {/* ID CARD SLOTS INDICATOR */}
            {scanMode === 'id_card' && (
              <div className="p-3 rounded-2xl bg-white border border-[#E5E5E7] space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-black">
                  <span>ID Card Composer (2-in-1 A4)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIdFrontDataUrl(null);
                      setIdBackDataUrl(null);
                      setIdCaptureTarget('front');
                    }}
                    className="text-[10px] text-red-600 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setIdCaptureTarget('front')}
                    className={`p-2 rounded-xl border text-center cursor-pointer ${
                      idCaptureTarget === 'front' ? 'border-blue-600 bg-blue-50/40' : 'border-[#E5E5E7]'
                    }`}
                  >
                    <span className="font-semibold block text-black">1. Front</span>
                    <span className="text-[#6E6E73]">{idFrontDataUrl ? 'Captured' : 'Pending'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdCaptureTarget('back')}
                    className={`p-2 rounded-xl border text-center cursor-pointer ${
                      idCaptureTarget === 'back' ? 'border-blue-600 bg-blue-50/40' : 'border-[#E5E5E7]'
                    }`}
                  >
                    <span className="font-semibold block text-black">2. Back</span>
                    <span className="text-[#6E6E73]">{idBackDataUrl ? 'Captured' : 'Pending'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* PAGE QUEUE */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-black">Scan Queue ({pages.length})</span>
              {pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPages([]);
                    setActivePageIndex(0);
                    setSourcePdfBytes(null);
                  }}
                  className="text-[11px] text-red-600 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {pages.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-dashed border-[#E5E5E7] bg-white space-y-2">
                <ImageIcon size={24} className="mx-auto text-[#A1A1AA]" />
                <p className="text-xs text-[#6E6E73]">
                  Start camera or upload photos / PDFs to begin scanning.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {pages.map((pg, idx) => (
                  <div
                    key={pg.id}
                    onClick={() => {
                      sound.click();
                      setActivePageIndex(idx);
                    }}
                    className={`p-2 rounded-2xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                      idx === activePageIndex
                        ? 'border-black bg-white shadow-xs ring-1 ring-black/10'
                        : 'border-[#E5E5E7] bg-white/80 hover:border-black/30'
                    }`}
                  >
                    <img
                      src={pg.processedDataUrl}
                      alt={`Page ${idx + 1}`}
                      className="w-11 h-14 object-cover rounded-lg border border-[#E5E5E7] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-black">Page {idx + 1}</span>
                        <span className="text-[10px] font-mono text-[#6E6E73]">{pg.filter}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={e => {
                            e.stopPropagation();
                            setPages(prev => {
                              const copy = [...prev];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              return copy;
                            });
                            setActivePageIndex(Math.max(0, idx - 1));
                          }}
                          className="p-1 rounded bg-[#F5F5F7] hover:bg-[#EBEBED] disabled:opacity-40 cursor-pointer"
                          title="Move earlier"
                        >
                          <ArrowLeft size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={e => {
                            e.stopPropagation();
                            setPages(prev => {
                              const copy = [...prev];
                              [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                              return copy;
                            });
                            setActivePageIndex(Math.min(pages.length - 1, idx + 1));
                          }}
                          className="p-1 rounded bg-[#F5F5F7] hover:bg-[#EBEBED] disabled:opacity-40 cursor-pointer"
                          title="Move later"
                        >
                          <ArrowRight size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setPages(prev => {
                              const filtered = prev.filter((_, i) => i !== idx);
                              setActivePageIndex(Math.max(0, Math.min(activePageIndex, filtered.length - 1)));
                              return filtered;
                            });
                          }}
                          className="p-1 rounded bg-red-50 text-red-600 hover:bg-red-100 ml-auto cursor-pointer"
                          title="Delete page"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* CENTER STAGE: CAMERA / CROP / SIGN / PREVIEW (5 cols) */}
          <div className="lg:col-span-5 bg-neutral-100 p-4 flex flex-col items-center justify-center relative overflow-y-auto">
            {isBusy && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full text-xs font-semibold shadow-md flex items-center gap-2"
                style={{ backgroundColor: '#111111', color: '#FFFFFF' }}>
                <RefreshCw size={12} className="animate-spin" />
                <span>Processing{ocrProgress > 0 && ocrProgress < 100 ? ` (${ocrProgress}%)` : '...'}</span>
              </div>
            )}

            {cameraOpen ? (
              <div className="w-full max-w-lg space-y-3">
                <div className="relative rounded-2xl overflow-hidden bg-neutral-900 border border-[#E5E5E7] shadow-lg aspect-[3/4] max-h-[58vh] mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />

                  {/* 3x3 Rule-of-Thirds Grid */}
                  {showGridOverlay && (
                    <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                      {Array.from({ length: 9 }).map((_, idx) => (
                        <div key={idx} className="border border-white/25" />
                      ))}
                    </div>
                  )}

                  {/* Spirit Level HUD */}
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-neutral-900/80 text-[10px] font-mono flex items-center gap-2"
                    style={{ color: '#FFFFFF' }}>
                    <span>Tilt: {levelTiltDeg}°</span>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        Math.abs(levelTiltDeg) <= 2 ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowGridOverlay(v => !v)}
                    className="px-3 py-2 rounded-full bg-white border border-[#E5E5E7] text-xs font-semibold text-black flex items-center gap-1.5 cursor-pointer"
                  >
                    <Grid size={13} />
                    <span>{showGridOverlay ? 'Hide Grid' : 'Show Grid'}</span>
                  </button>

                  {!qrLiveScanning && (
                    <button
                      type="button"
                      onClick={handleCaptureCameraFrame}
                      className="px-5 py-2.5 rounded-full text-xs font-bold shadow-md flex items-center gap-2 cursor-pointer"
                      style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                    >
                      <Camera size={15} />
                      <span>Capture Frame</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3 py-2 rounded-full bg-white border border-[#E5E5E7] text-xs font-semibold text-black cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : activePage ? (
              <div className="w-full flex flex-col items-center gap-3">
                {/* Quick Toolbar above stage */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 bg-white px-3 py-1.5 rounded-full border border-[#E5E5E7] shadow-2xs text-xs">
                  <button
                    type="button"
                    onClick={() => handleRotateActivePage(false)}
                    className="px-2 py-1 rounded-full hover:bg-[#F5F5F7] text-black flex items-center gap-1 cursor-pointer"
                    title="Rotate Left 90°"
                  >
                    <RotateCcw size={13} />
                    <span>-90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateActivePage(true)}
                    className="px-2 py-1 rounded-full hover:bg-[#F5F5F7] text-black flex items-center gap-1 cursor-pointer"
                    title="Rotate Right 90°"
                  >
                    <RotateCw size={13} />
                    <span>+90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setToolTab('crop')}
                    className="px-2.5 py-1 rounded-full hover:bg-[#F5F5F7] text-black font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Crop size={13} />
                    <span>4-Corner Crop</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRunOcrOnActivePage}
                    className="px-2.5 py-1 rounded-full hover:bg-[#F5F5F7] text-black font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <ScanText size={13} />
                    <span>Run OCR</span>
                  </button>
                </div>

                {/* INTERACTIVE PREVIEW / CROP QUAD / SIGNATURE PLACEMENT */}
                {toolTab === 'crop' ? (
                  <div className="space-y-2.5 w-full max-w-md flex flex-col items-center">
                    <div
                      ref={cropStageRef}
                      onPointerMove={handleCropPointerMove}
                      onPointerUp={() => setDraggingCornerIdx(null)}
                      onPointerLeave={() => setDraggingCornerIdx(null)}
                      className="relative inline-block select-none touch-none rounded-xl overflow-hidden shadow-lg bg-white border border-[#E5E5E7]"
                    >
                      <img
                        src={activePage.originalDataUrl}
                        alt="Crop target"
                        draggable={false}
                        className="max-h-[54vh] w-auto block"
                      />
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        <polygon
                          points={cropQuad.map(p => `${p.x * 100},${p.y * 100}`).join(' ')}
                          fill="rgba(37, 99, 235, 0.16)"
                          stroke="#2563EB"
                          strokeWidth="0.9"
                        />
                      </svg>
                      {cropQuad.map((pt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onPointerDown={e => {
                            e.preventDefault();
                            setDraggingCornerIdx(idx);
                          }}
                          style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-blue-600 border-2 border-white shadow-md cursor-grab active:cursor-grabbing"
                          aria-label={`Corner ${idx + 1}`}
                        />
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const quad = await detectDocumentEdgesDataUrl(activePage.originalDataUrl);
                          setCropQuad(quad);
                        }}
                        className="px-3 py-1.5 rounded-full bg-white border border-[#E5E5E7] text-xs font-semibold text-black cursor-pointer"
                      >
                        Auto-Detect Edges
                      </button>
                      <button
                        type="button"
                        onClick={() => setCropQuad(DEFAULT_QUAD)}
                        className="px-3 py-1.5 rounded-full bg-white border border-[#E5E5E7] text-xs text-black cursor-pointer"
                      >
                        Full Frame
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyPerspectiveWarp}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm cursor-pointer flex items-center gap-1.5"
                        style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                      >
                        <Check size={13} />
                        <span>Apply Perspective Warp</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="relative inline-block rounded-xl overflow-hidden shadow-lg bg-white border border-[#E5E5E7] cursor-crosshair"
                    onClick={e => {
                      if (toolTab !== 'sign' || !activeSigDataUrl) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Math.max(0, Math.min(1 - sigPlacement.normWidth, (e.clientX - rect.left) / rect.width - sigPlacement.normWidth / 2));
                      const ny = Math.max(0, Math.min(1 - sigPlacement.normHeight, (e.clientY - rect.top) / rect.height - sigPlacement.normHeight / 2));
                      setSigPlacement(p => ({ ...p, normX: nx, normY: ny }));
                    }}
                  >
                    <img
                      src={activePage.processedDataUrl}
                      alt={`Page ${activePageIndex + 1}`}
                      className="max-h-[58vh] w-auto block"
                    />
                    {toolTab === 'sign' && activeSigDataUrl && (
                      <div
                        style={{
                          left: `${sigPlacement.normX * 100}%`,
                          top: `${sigPlacement.normY * 100}%`,
                          width: `${sigPlacement.normWidth * 100}%`,
                          height: `${sigPlacement.normHeight * 100}%`,
                          opacity: sigPlacement.opacity
                        }}
                        className="absolute border-2 border-dashed border-blue-600 bg-blue-500/10 pointer-events-none flex items-center justify-center"
                      >
                        <img
                          src={activeSigDataUrl}
                          alt="Signature preview"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                )}

                <span className="text-[11px] font-mono text-[#6E6E73]">
                  Page {activePageIndex + 1} of {pages.length} • {activePage.width} × {activePage.height}px
                  {toolTab === 'sign' && activeSigDataUrl ? ' (Click anywhere on page to position signature)' : ''}
                </span>
              </div>
            ) : (
              <div className="text-center space-y-3 max-w-xs">
                <div className="w-16 h-16 rounded-2xl bg-white border border-[#E5E5E7] flex items-center justify-center mx-auto shadow-xs">
                  <Sparkles size={26} className="text-black" />
                </div>
                <h3 className="text-sm font-bold text-black">DocScanner Studio Canvas</h3>
                <p className="text-xs text-[#6E6E73]">
                  Choose a scan mode above and start your camera, drop images/PDFs on the left, or open PDF Tools on the right.
                </p>
              </div>
            )}
          </div>

          {/* RIGHT INSPECTOR: TOOLS + EXPORT / SAVE TO UVL (4 cols) */}
          <div className="lg:col-span-4 border-l border-[#E5E5E7] bg-white p-4 flex flex-col gap-4 overflow-y-auto">
            {/* INSPECTOR TOOL TABS */}
            <div className="grid grid-cols-3 gap-1 bg-[#F5F5F7] p-1 rounded-2xl border border-[#E5E5E7] text-[11px] font-medium">
              {(
                [
                  { id: 'enhance', label: 'Filters', icon: Sparkles },
                  { id: 'crop', label: 'Crop / Rotate', icon: Crop },
                  { id: 'sign', label: 'E-Sign / Stamp', icon: PenTool },
                  { id: 'ocr', label: 'OCR Text', icon: ScanText },
                  { id: 'qr', label: 'QR Decode', icon: QrCode },
                  { id: 'pdf_tools', label: 'PDF Toolkit', icon: Layers }
                ] as Array<{ id: StudioToolTab; label: string; icon: any }>
              ).map(tab => {
                const Icon = tab.icon;
                const active = toolTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      sound.click();
                      setToolTab(tab.id);
                    }}
                    className="px-2 py-1.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition-all"
                    style={
                      active
                        ? { backgroundColor: '#111111', color: '#FFFFFF', fontWeight: 600 }
                        : { color: '#6E6E73' }
                    }
                  >
                    <Icon size={12} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TOOL 1: 9 FILTERS & FINE-TUNING */}
            {toolTab === 'enhance' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-black">Document Enhancement (9 Presets)</span>
                  {pages.length > 1 && activePage && (
                    <button
                      type="button"
                      onClick={() =>
                        updateActivePageFilter(
                          activePage.filter,
                          activePage.intensity,
                          activePage.brightness,
                          activePage.contrast,
                          true
                        )
                      }
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Apply to All ({pages.length})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {FILTER_PRESETS.map(p => {
                    const selected = activePage?.filter === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!activePage}
                        onClick={() =>
                          activePage &&
                          updateActivePageFilter(p.id, activePage.intensity, activePage.brightness, activePage.contrast)
                        }
                        title={p.desc}
                        className="px-2 py-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-50"
                        style={
                          selected
                            ? { backgroundColor: '#111111', color: '#FFFFFF', borderColor: '#111111' }
                            : { backgroundColor: '#F5F5F7', color: '#111111', borderColor: '#E5E5E7' }
                        }
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {activePage && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5 text-xs">
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#6E6E73]">Filter Intensity</span>
                        <span className="font-mono font-semibold text-black">{Math.round(activePage.intensity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(activePage.intensity * 100)}
                        onChange={e =>
                          updateActivePageFilter(
                            activePage.filter,
                            Number(e.target.value) / 100,
                            activePage.brightness,
                            activePage.contrast
                          )
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#6E6E73]">Brightness</span>
                        <span className="font-mono font-semibold text-black">{activePage.brightness}</span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        value={activePage.brightness}
                        onChange={e =>
                          updateActivePageFilter(
                            activePage.filter,
                            activePage.intensity,
                            Number(e.target.value),
                            activePage.contrast
                          )
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#6E6E73]">Contrast</span>
                        <span className="font-mono font-semibold text-black">{activePage.contrast}</span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        value={activePage.contrast}
                        onChange={e =>
                          updateActivePageFilter(
                            activePage.filter,
                            activePage.intensity,
                            activePage.brightness,
                            Number(e.target.value)
                          )
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TOOL 2: CROP INSTRUCTIONS */}
            {toolTab === 'crop' && (
              <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5 text-xs">
                <h4 className="font-bold text-black">Perspective Edge Dewarping</h4>
                <p className="text-[#6E6E73]">
                  Drag the 4 blue corner handles on the canvas over your document sheet edges, then click <b>Apply Perspective Warp</b> for a flat top-down scan.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!activePage}
                    onClick={() => handleRotateActivePage(false)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-semibold cursor-pointer"
                  >
                    Rotate -90°
                  </button>
                  <button
                    type="button"
                    disabled={!activePage}
                    onClick={() => handleRotateActivePage(true)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-semibold cursor-pointer"
                  >
                    Rotate +90°
                  </button>
                </div>
              </div>
            )}

            {/* TOOL 3: SIGNATURE & STAMP STUDIO */}
            {toolTab === 'sign' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-black">Draw Signature Pad</span>
                    <button
                      type="button"
                      onClick={handleClearSigPad}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer"
                    >
                      Clear Pad
                    </button>
                  </div>
                  <canvas
                    ref={sigDrawCanvasRef}
                    width={360}
                    height={120}
                    onPointerDown={handleSigPadDown}
                    onPointerMove={handleSigPadMove}
                    onPointerUp={handleSigPadUp}
                    onPointerLeave={handleSigPadUp}
                    className="w-full h-24 bg-white rounded-xl border border-[#E5E5E7] touch-none cursor-crosshair"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[#6E6E73]">Ink:</span>
                      {[
                        { label: 'Black', rgb: [17, 24, 39] as [number, number, number] },
                        { label: 'Blue', rgb: [29, 78, 216] as [number, number, number] },
                        { label: 'Red', rgb: [185, 28, 28] as [number, number, number] }
                      ].map(c => (
                        <button
                          key={c.label}
                          type="button"
                          onClick={() => {
                            setSigInkColor(c.rgb);
                            if (sigRawUpload) reprocessUploadedSig(sigRawUpload, sigBgThreshold, c.rgb, sigFlipH, sigFlipV);
                          }}
                          className="w-5 h-5 rounded-full border border-neutral-300 cursor-pointer"
                          style={{ backgroundColor: `rgb(${c.rgb.join(',')})` }}
                          title={c.label}
                        />
                      ))}
                    </div>

                    <label className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] font-semibold cursor-pointer text-[11px]">
                      Upload Photo Sign
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async e => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await fileToDataUrl(f);
                          setSigRawUpload(url);
                          await reprocessUploadedSig(url, sigBgThreshold, sigInkColor, sigFlipH, sigFlipV);
                        }}
                      />
                    </label>
                  </div>

                  {sigRawUpload && (
                    <div className="space-y-1.5 pt-1 border-t border-[#E5E5E7]">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#6E6E73]">Paper Background Removal Threshold: {sigBgThreshold}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const next = !sigFlipH;
                              setSigFlipH(next);
                              reprocessUploadedSig(sigRawUpload, sigBgThreshold, sigInkColor, next, sigFlipV);
                            }}
                            className="p-1 rounded bg-white border border-[#E5E5E7] cursor-pointer"
                            title="Flip Horizontal"
                          >
                            <FlipHorizontal size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = !sigFlipV;
                              setSigFlipV(next);
                              reprocessUploadedSig(sigRawUpload, sigBgThreshold, sigInkColor, sigFlipH, next);
                            }}
                            className="p-1 rounded bg-white border border-[#E5E5E7] cursor-pointer"
                            title="Flip Vertical"
                          >
                            <FlipVertical size={11} />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={90}
                        max={240}
                        value={sigBgThreshold}
                        onChange={e => {
                          const t = Number(e.target.value);
                          setSigBgThreshold(t);
                          reprocessUploadedSig(sigRawUpload, t, sigInkColor, sigFlipH, sigFlipV);
                        }}
                        className="w-full"
                      />
                    </div>
                  )}

                  {activeSigDataUrl && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={sigLabelInput}
                        onChange={e => setSigLabelInput(e.target.value)}
                        placeholder="Preset name..."
                        className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveSignaturePreset}
                        className="px-2.5 py-1 rounded-lg font-semibold text-[11px] cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                      >
                        Save Preset
                      </button>
                    </div>
                  )}
                </div>

                {/* Saved Signature Presets */}
                {savedSignatures.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="font-bold text-black">Saved Signatures</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {savedSignatures.map(sig => (
                        <div
                          key={sig.id}
                          onClick={() => setActiveSigDataUrl(sig.dataUrl)}
                          className={`p-2 rounded-xl border cursor-pointer flex items-center justify-between ${
                            activeSigDataUrl === sig.dataUrl ? 'border-black bg-neutral-50' : 'border-[#E5E5E7] bg-white'
                          }`}
                        >
                          <img src={sig.dataUrl} alt={sig.name} className="h-6 max-w-[90px] object-contain" />
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setSavedSignatures(prev => prev.filter(s => s.id !== sig.id));
                            }}
                            className="text-red-500 p-0.5 cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stamp Size & Opacity */}
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7]">
                  <div>
                    <span className="text-[10px] text-[#6E6E73] block">Width: {Math.round(sigPlacement.normWidth * 100)}%</span>
                    <input
                      type="range"
                      min={10}
                      max={65}
                      value={Math.round(sigPlacement.normWidth * 100)}
                      onChange={e =>
                        setSigPlacement(p => ({ ...p, normWidth: Number(e.target.value) / 100 }))
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#6E6E73] block">Opacity: {Math.round(sigPlacement.opacity * 100)}%</span>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={Math.round(sigPlacement.opacity * 100)}
                      onChange={e =>
                        setSigPlacement(p => ({ ...p, opacity: Number(e.target.value) / 100 }))
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!activePage || !activeSigDataUrl}
                    onClick={handleStampActivePage}
                    className="flex-1 px-3 py-2 rounded-xl font-semibold disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                  >
                    Stamp Active Page
                  </button>
                  <button
                    type="button"
                    disabled={!activeSigDataUrl || (pages.length === 0 && !sourcePdfBytes)}
                    onClick={() => handleVectorSignPdf(false)}
                    className="px-3 py-2 rounded-xl font-semibold disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                    title="Embeds sharp vector PNG onto PDF"
                  >
                    Vector Sign PDF
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      disabled={!activeSigDataUrl}
                      onClick={() => handleVectorSignPdf(true)}
                      className="px-3 py-2 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] font-semibold text-black disabled:opacity-40 cursor-pointer"
                    >
                      Sign All Pages
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* TOOL 4: OCR ENGINE */}
            {toolTab === 'ocr' && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={ocrLanguage}
                    onChange={e => setOcrLanguage(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-[#E5E5E7] bg-[#F5F5F7] text-xs font-medium"
                  >
                    <option value="eng">English (eng)</option>
                    <option value="hin">Hindi (hin)</option>
                    <option value="spa">Spanish (spa)</option>
                    <option value="fra">French (fra)</option>
                    <option value="deu">German (deu)</option>
                  </select>

                  <button
                    type="button"
                    disabled={!activePage || isBusy}
                    onClick={handleRunOcrOnActivePage}
                    className="px-3 py-1.5 rounded-xl font-semibold disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                  >
                    Extract Text (Page {activePageIndex + 1})
                  </button>
                </div>

                {ocrConfidence !== null && (
                  <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-mono">
                    OCR Confidence: {ocrConfidence}%
                  </span>
                )}

                <textarea
                  rows={8}
                  value={ocrText}
                  onChange={e => setOcrText(e.target.value)}
                  placeholder="Extracted OCR text will appear here (editable and saved automatically as searchable metadata when publishing to UVL Documents)..."
                  className="w-full p-3 rounded-2xl border border-[#E5E5E7] bg-[#F5F5F7] text-xs text-black font-mono outline-none"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!ocrText.trim() || isBusy}
                    onClick={handleCleanOcrWithAi}
                    className="px-3 py-1.5 rounded-xl font-semibold disabled:opacity-40 cursor-pointer flex items-center gap-1"
                    style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                  >
                    <Sparkles size={12} />
                    <span>AI Clean (Gemini)</span>
                  </button>
                  <button
                    type="button"
                    disabled={!ocrText.trim()}
                    onClick={() => {
                      navigator.clipboard.writeText(ocrText);
                      setStatusMessage('Copied OCR text to clipboard.');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#E5E5E7] bg-[#F5F5F7] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy size={12} />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    disabled={!ocrText.trim()}
                    onClick={() => {
                      const blob = new Blob([ocrText], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      downloadDataUrlFile(url, `${(docTitle || 'ocr_output').replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`);
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#E5E5E7] bg-[#F5F5F7] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Download size={12} />
                    <span>.txt</span>
                  </button>
                </div>
              </div>
            )}

            {/* TOOL 5: QR SCANNER & LINKLY BRIDGE */}
            {toolTab === 'qr' && (
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                  <span className="font-bold text-black block">QR Code Reader & Decoder</span>
                  <p className="text-[11px] text-[#6E6E73]">
                    Scan QR codes live with camera or upload any QR screenshot. Safe URLs can be sent straight to Linkly Shortener.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScanMode('qr');
                        startCamera(true);
                      }}
                      className="px-3 py-1.5 rounded-xl font-semibold cursor-pointer flex items-center gap-1.5"
                      style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                    >
                      <Camera size={13} />
                      <span>Scan Live QR</span>
                    </button>
                    <label className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-semibold cursor-pointer">
                      Upload QR Image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async e => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await fileToDataUrl(f);
                          const decoded = await decodeQrFromDataUrl(url);
                          if (decoded?.text) {
                            sound.patchStamp();
                            setQrResult(decoded.text);
                            setStatusMessage('QR Code decoded.');
                          } else {
                            setErrorMessage('No QR code detected in uploaded image.');
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                {qrResult && (
                  <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                      Decoded QR Payload
                    </span>
                    <div className="p-2.5 rounded-xl bg-white border border-emerald-200 font-mono text-[11px] text-black break-all">
                      {qrResult}
                    </div>
                    {!isQrSafeHttpUrl && /^https?:|^javascript:|^data:/i.test(qrResult.trim()) && (
                      <span className="text-[11px] text-red-600 block font-medium">
                        Blocked unsafe or local/private URL scheme from direct execution.
                      </span>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(qrResult);
                          setStatusMessage('Copied QR payload.');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={12} />
                        <span>Copy Payload</span>
                      </button>

                      {isQrSafeHttpUrl && (
                        <>
                          <a
                            href={normalizeHttpUrl(qrResult)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-semibold flex items-center gap-1 text-black"
                          >
                            <ExternalLink size={12} />
                            <span>Open URL</span>
                          </a>
                          {onSendUrlToLinkly && (
                            <button
                              type="button"
                              onClick={() => onSendUrlToLinkly(normalizeHttpUrl(qrResult))}
                              className="px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1 cursor-pointer"
                              style={{ backgroundColor: '#2563EB', color: '#FFFFFF' }}
                            >
                              <Link2 size={12} />
                              <span>Shorten & Track in Linkly</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TOOL 6: FULL PDF TOOLKIT */}
            {toolTab === 'pdf_tools' && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'merge', label: 'Merge' },
                      { id: 'split', label: 'Split' },
                      { id: 'compress', label: 'Compress' },
                      { id: 'pdf_to_jpg', label: 'PDF->JPG' },
                      { id: 'unlock', label: 'Unlock' }
                    ] as Array<{ id: PdfUtilityTab; label: string }>
                  ).map(u => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setPdfUtilTab(u.id)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                      style={
                        pdfUtilTab === u.id
                          ? { backgroundColor: '#2563EB', color: '#FFFFFF' }
                          : { backgroundColor: '#F5F5F7', color: '#111111' }
                      }
                    >
                      {u.label}
                    </button>
                  ))}
                </div>

                {/* MERGE */}
                {pdfUtilTab === 'merge' && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-black flex items-center gap-1.5">
                        <Layers size={13} />
                        Merge PDFs ({mergeInputs.length})
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] font-semibold cursor-pointer text-[11px]">
                        + Add PDF Files
                        <input
                          type="file"
                          accept="application/pdf"
                          multiple
                          className="hidden"
                          onChange={async e => {
                            const files = Array.from(e.target.files || []);
                            for (const f of files) {
                              const bytes = await f.arrayBuffer();
                              setMergeInputs(prev => [...prev, { id: `m_${Date.now()}_${f.name}`, name: f.name, bytes }]);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    {documents.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-[#6E6E73] block">Quick-add from UVL Documents:</span>
                        <div className="flex flex-wrap gap-1">
                          {documents.slice(0, 6).map(d => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => handleAddMergeFromLibrary(d)}
                              className="px-2 py-0.5 rounded-full bg-white border border-[#E5E5E7] text-[10px] hover:border-black cursor-pointer"
                            >
                              + {d.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {mergeInputs.map((m, idx) => (
                        <div key={m.id} className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5E5E7] flex items-center justify-between text-[11px]">
                          <span className="truncate font-medium">{idx + 1}. {m.name}</span>
                          <button
                            type="button"
                            onClick={() => setMergeInputs(prev => prev.filter(x => x.id !== m.id))}
                            className="text-red-500 ml-2 cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunMerge(false)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                      >
                        Download Merged
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunMerge(true)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#ff86be' }}
                      >
                        Save to Library
                      </button>
                    </div>
                  </div>
                )}

                {/* SPLIT */}
                {pdfUtilTab === 'split' && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-black flex items-center gap-1.5">
                        <Scissors size={13} />
                        Split / Extract Pages
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] font-semibold cursor-pointer text-[11px]">
                        Load PDF
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const buf = await f.arrayBuffer();
                            const imgs = await pdfToImageDataUrls(buf, { scale: 0.5, maxPages: 200 });
                            setSplitTargetBytes(buf);
                            setSplitTotalPages(imgs.length);
                            setSplitRangeExpr(imgs.length > 1 ? `1-${Math.min(2, imgs.length)}` : '1');
                          }}
                        />
                      </label>
                    </div>
                    <p className="text-[11px] text-[#6E6E73]">
                      Total pages detected: <b>{splitTotalPages || pages.length || 0}</b>. Enter 1-based range (e.g. <code>1-3, 5</code>).
                    </p>
                    <input
                      type="text"
                      value={splitRangeExpr}
                      onChange={e => setSplitRangeExpr(e.target.value)}
                      placeholder="1-2, 4"
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] font-mono text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunSplit(false)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                      >
                        Download Split
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunSplit(true)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#ff86be' }}
                      >
                        Save Split to Library
                      </button>
                    </div>
                  </div>
                )}

                {/* COMPRESS */}
                {pdfUtilTab === 'compress' && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-black flex items-center gap-1.5">
                        <Minimize2 size={13} />
                        Compress PDF
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] font-semibold cursor-pointer text-[11px]">
                        Choose PDF
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            setCompressTargetBytes(await f.arrayBuffer());
                            setCompressReport(null);
                          }}
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(['low', 'medium', 'high'] as const).map(lvl => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setCompressLevel(lvl)}
                          className="py-1.5 rounded-xl border text-[11px] font-semibold capitalize cursor-pointer"
                          style={
                            compressLevel === lvl
                              ? { backgroundColor: '#111111', color: '#FFFFFF', borderColor: '#111111' }
                              : { backgroundColor: '#FFFFFF', color: '#111111', borderColor: '#E5E5E7' }
                          }
                        >
                          {lvl === 'low' ? 'Low (HD)' : lvl === 'medium' ? 'Balanced' : 'High (Small)'}
                        </button>
                      ))}
                    </div>

                    {compressReport && (
                      <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono">
                        {(compressReport.originalSize / 1024).toFixed(0)} KB {'->'} {(compressReport.compressedSize / 1024).toFixed(0)} KB ({compressReport.savingsPercent}% saved)
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunCompress(false)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                      >
                        Download Compressed
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunCompress(true)}
                        className="flex-1 py-1.5 rounded-xl font-semibold cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#ff86be' }}
                      >
                        Save to Library
                      </button>
                    </div>
                  </div>
                )}

                {/* PDF -> JPGs */}
                {pdfUtilTab === 'pdf_to_jpg' && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-black">Extract PDF Pages as JPGs</span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!sourcePdfBytes && pages.length === 0) return;
                          setIsBusy(true);
                          try {
                            if (sourcePdfBytes) {
                              const imgs = await pdfToImageDataUrls(sourcePdfBytes, { scale: 1.5, maxPages: 30 });
                              setJpgExports(imgs.map(i => ({ pageNumber: i.pageNumber, dataUrl: i.dataUrl })));
                            } else {
                              setJpgExports(pages.map((p, i) => ({ pageNumber: i + 1, dataUrl: p.processedDataUrl })));
                            }
                          } finally {
                            setIsBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg font-semibold text-[11px] cursor-pointer"
                        style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                      >
                        Render JPGs
                      </button>
                    </div>
                    {jpgExports.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                        {jpgExports.map(item => (
                          <button
                            key={item.pageNumber}
                            type="button"
                            onClick={() => downloadDataUrlFile(item.dataUrl, `page_${item.pageNumber}.jpg`)}
                            className="p-1 rounded-xl bg-white border border-[#E5E5E7] hover:border-black cursor-pointer text-center"
                          >
                            <img src={item.dataUrl} alt={`Page ${item.pageNumber}`} className="w-full h-16 object-cover rounded" />
                            <span className="text-[10px] font-mono text-black">DL P{item.pageNumber}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* UNLOCK AUTHORIZED PDF */}
                {pdfUtilTab === 'unlock' && (
                  <div className="p-3 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-black flex items-center gap-1.5">
                        <Unlock size={13} />
                        Unlock Password PDF
                      </span>
                      <label className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E5E7] font-semibold cursor-pointer text-[11px]">
                        Choose PDF
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (f) setUnlockTargetBytes(await f.arrayBuffer());
                          }}
                        />
                      </label>
                    </div>
                    <input
                      type="password"
                      value={unlockPasscode}
                      onChange={e => setUnlockPasscode(e.target.value)}
                      placeholder="Authorized PDF passcode..."
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-[#E5E5E7] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleRunUnlockPdf}
                      className="w-full py-1.5 rounded-xl font-semibold cursor-pointer"
                      style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                    >
                      Verify Passcode & Download Unlocked PDF
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* BUILD & PUBLISH PDF FOOTER PANEL */}
            <div className="mt-auto pt-3 border-t border-[#E5E5E7] space-y-2.5">
              <span className="text-xs font-bold text-black flex items-center gap-1.5">
                <FileText size={13} />
                Publish / Export Scanned PDF
              </span>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  value={docTitle}
                  onChange={e => setDocTitle(e.target.value)}
                  placeholder="Document Title"
                  className="px-2.5 py-1.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] text-black outline-none"
                />
                <input
                  type="text"
                  value={docFolder}
                  onChange={e => setDocFolder(e.target.value)}
                  placeholder="Folder (e.g. Scanned Docs)"
                  className="px-2.5 py-1.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] text-black outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <select
                  value={pdfPageSize}
                  onChange={e => setPdfPageSize(e.target.value as 'a4' | 'letter' | 'fit')}
                  className="px-2.5 py-1.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] text-black outline-none"
                >
                  <option value="a4">Page Size: A4</option>
                  <option value="letter">Page Size: Letter</option>
                  <option value="fit">Page Size: Fit Image</option>
                </select>

                <div className="relative">
                  <Lock size={11} className="absolute left-2.5 top-2.5 text-[#6E6E73]" />
                  <input
                    type="password"
                    value={pdfEncryptPassword}
                    onChange={e => setPdfEncryptPassword(e.target.value)}
                    placeholder="Optional PDF password"
                    className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] text-black outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={handleDownloadPdf}
                  className="px-3 py-2 rounded-full border border-[#E5E5E7] bg-[#F5F5F7] hover:bg-[#EBEBED] text-black text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Download size={13} />
                  <span>Download PDF</span>
                </button>

                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={() => handleSaveToUvlLibrary(false)}
                  className="px-3 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer shadow-xs"
                  style={{ backgroundColor: '#111111', color: '#FFFFFF' }}
                >
                  <Save size={13} />
                  <span>Save to Library</span>
                </button>
              </div>

              {initialDocument && (
                <button
                  type="button"
                  disabled={pages.length === 0 || isBusy}
                  onClick={() => handleSaveToUvlLibrary(true)}
                  className="w-full px-3 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  style={{ backgroundColor: '#ff86be', color: '#111111' }}
                >
                  <Save size={13} />
                  <span>Save as Version {initialDocument.currentVersionNumber + 1} of "{initialDocument.name}"</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
