"use client";

import { useCallback, useRef, useState } from "react";
import { createWorker, type LoggerMessage } from "tesseract.js";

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
  // tesseract.js v7: workers come pre-loaded; language is set at creation via
  // createWorker(langs) and switched later with worker.reinitialize(lang).
  const workerRef = useRef<any>(null);
  const currentLanguageRef = useRef<OcrLanguage>("eng");
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const initialize = useCallback(async () => {
    if (workerRef.current) {
      setIsReady(true);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      // v7 API: createWorker(langs, oem, options). options.logger receives
      // progress messages while recognizing.
      const worker: any = await createWorker("eng", undefined, {
        logger: (m: LoggerMessage) => {
          if (m.status === "recognizing text") {
            setProgress(Math.round((m.progress ?? 0) * 100));
          }
        },
      });
      workerRef.current = worker;
      currentLanguageRef.current = "eng";
      setIsReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed to initialize");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const recognize = useCallback(
    async (file: File, language: OcrLanguage = "eng") => {
      await initialize();
      const worker: any = workerRef.current;

      if (!worker) {
        const msg = "OCR worker is not initialized";
        setError(msg);
        throw new Error(msg);
      }

      // Switch language if needed (v7 loads missing language data automatically).
      if (currentLanguageRef.current !== language) {
        await worker.reinitialize(language);
        currentLanguageRef.current = language;
      }

      setIsLoading(true);
      setError(null);
      setProgress(0);

      try {
        // Request text + blocks so we get per-word bounding boxes.
        const result: any = await worker.recognize(file, {}, {
          text: true,
          blocks: true,
        });
        const page = result.data;

        const words: OcrWord[] = [];
        page.blocks?.forEach((block: any) => {
          block.paragraphs.forEach((para: any) => {
            para.lines.forEach((line: any) => {
              line.words.forEach((w: any) => {
                words.push({
                  text: w.text,
                  confidence: w.confidence,
                  bbox: [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1],
                });
              });
            });
          });
        });

        return {
          text: page.text,
          confidence: page.confidence,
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
