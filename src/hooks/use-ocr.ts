"use client";

import { useCallback, useRef, useState } from "react";
import { createWorker } from "tesseract.js";

export type OcrLanguage = "eng" | "swa"; // English, Swahili (spec first-class languages)

interface OcrWord {
  text: string;
  confidence: number;
  bbox: [number, number, number, number];
}

interface UseOcrReturn {
  recognize: (file: File, language?: OcrLanguage) => Promise<{
    text: string;
    confidence: number;
    words: OcrWord[];
  }>;
  isLoading: boolean;
  progress: number;
  error: string | null;
  isReady: boolean;
}

export function useOcr(): UseOcrReturn {
  // tesseract.js type definitions lag the runtime API, so the worker is held
  // loosely and exercised through its real methods at runtime.
  const workerRef = useRef<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const initialize = useCallback(async (language: OcrLanguage) => {
    if (workerRef.current) {
      setIsReady(true);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      // Runtime API differs from the bundled type definitions; cast to any.
      const worker: any = await createWorker();
      workerRef.current = worker;
      await worker.load();
      await worker.loadLanguage(language);
      await worker.initialize(language);
      setIsReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed to initialize");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const recognize = useCallback(
    async (file: File, language: OcrLanguage = "eng") => {
      if (!workerRef.current) {
        await initialize(language);
      }
      const worker: any = workerRef.current;

      setIsLoading(true);
      setError(null);
      setProgress(0);

      try {
        await worker.loadLanguage(language);
        await worker.initialize(language);

        const result: any = await worker.recognize(file, {
          progressCallback: (p: any) => setProgress(Math.round(p.progress * 100)),
        });

        const words: OcrWord[] = (result.data.words ?? []).map((w: any) => ({
          text: w.text,
          confidence: w.confidence,
          bbox: [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1],
        }));

        return {
          text: result.data.text,
          confidence: result.data.confidence,
          words,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "OCR recognition failed";
        setError(message);
        throw new Error(message);
      } finally {
        setIsLoading(false);
        setProgress(0);
      }
    },
    [initialize]
  );

  return { recognize, isLoading, progress, error, isReady };
}
