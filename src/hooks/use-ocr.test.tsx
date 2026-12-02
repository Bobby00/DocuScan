/// <reference types="vitest" />

import { act, renderHook, waitFor } from "@testing-library/react";
import { createWorker } from "tesseract.js";

import { useOcr } from "./use-ocr";

const mockRecognize = vi.fn();
const mockReinitialize = vi.fn();
const mockTerminate = vi.fn();
const mockLoadLanguage = vi.fn();
const mockInitialize = vi.fn();

vi.mock("tesseract.js", () => ({
  createWorker: vi.fn(async () => ({
    recognize: mockRecognize,
    reinitialize: mockReinitialize,
    loadLanguage: mockLoadLanguage,
    initialize: mockInitialize,
    terminate: mockTerminate,
  })),
}));

const makeResult = (text: string, confidence: number, words: any[] = []) => ({
  data: {
    text,
    confidence,
    blocks: [
      {
        paragraphs: [
          {
            lines: [
              {
                words: words.map((w) => ({
                  text: w.text,
                  confidence: w.confidence,
                  bbox: { x0: 0, y0: 0, x1: 10, y1: 10 },
                })),
              },
            ],
          },
        ],
      },
    ],
  },
});

describe("useOcr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("recognizes text from an image file", async () => {
    mockRecognize.mockResolvedValue(
      makeResult("WESTSIDE MARKET", 96, [
        { text: "WESTSIDE", confidence: 98 },
        { text: "MARKET", confidence: 94 },
      ])
    );

    const { result } = renderHook(() => useOcr());

    await act(async () => {
      await result.current.recognize(
        new File([""], "receipt.png", { type: "image/png" })
      );
    });

    await waitFor(() => expect(result.current.error).toBeNull());
    expect(mockRecognize).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
  });

  it("returns per-word confidence and bboxes", async () => {
    mockRecognize.mockResolvedValue(
      makeResult("Total $24.55", 90, [
        { text: "Total", confidence: 97 },
        { text: "$24.55", confidence: 92 },
      ])
    );

    const { result } = renderHook(() => useOcr());

    await act(async () => {
      const output = await result.current.recognize(
        new File([""], "receipt.png", { type: "image/png" })
      );
      expect(output.words).toHaveLength(2);
      expect(output.words[0].text).toBe("Total");
      expect(output.words[0].confidence).toBe(97);
      expect(output.words[0].bbox).toEqual([0, 0, 10, 10]);
      expect(output.text).toBe("Total $24.55");
      expect(output.confidence).toBe(90);
    });
  });

  it("switches language when requested", async () => {
    mockRecognize.mockResolvedValue(makeResult("texto", 90));

    const { result } = renderHook(() => useOcr());

    await act(async () => {
      await result.current.recognize(
        new File([""], "receipt.png", { type: "image/png" }),
        "swa"
      );
    });

    await waitFor(() => expect(mockReinitialize).toHaveBeenCalledWith("swa"));
  });
});
