/**
 * The browser side of the booklet reader, with a stub fetch: no network, no key.
 */
import { describe, expect, it } from "vitest";

import type { BookletReading, IsoDate } from "@/lib/contracts";
import { unavailableReading } from "@/engine/booklet-interpret";
import { BOOKLET_ROUTE, readBookletViaServer } from "./booklet-client";

const TODAY = "2026-12-05" as IsoDate;
const photo = (name = "p1.png", type = "image/png") => new File([new Uint8Array([137, 80, 78, 71])], name, { type });

function okReading(name: string): BookletReading {
  return { ...unavailableReading([name], null, "ok"), status: "ok", images: [name], sectionsSeen: [{ pageNumber: 1, sectionType: "influenza", rows: 0 }] };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("readBookletViaServer", () => {
  it("sends one request per photo, to the booklet route, with the photo base64-encoded", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetchStub = async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      const name = (JSON.parse(String(init?.body)) as { images: { name: string }[] }).images[0]!.name;
      return jsonResponse(okReading(name));
    };
    const review = await readBookletViaServer([photo("a.png"), photo("b.png")], TODAY, fetchStub);
    expect(calls.map((call) => call.url)).toEqual([BOOKLET_ROUTE, BOOKLET_ROUTE]);
    const first = calls[0]?.body as { images: { mimeType: string; dataBase64: string }[] };
    expect(first.images[0]?.mimeType).toBe("image/png");
    expect(first.images[0]?.dataBase64).toBe("iVBORw==");
    expect(review.reading.images).toEqual(["a.png", "b.png"]);
    expect(review.reading.status).toBe("ok");
  });

  it("a server error on a page gives information missing for that booklet, never a mock reading", async () => {
    const review = await readBookletViaServer([photo()], TODAY, async () => jsonResponse({ error: "boom" }, 500));
    expect(review.entries).toEqual([]);
    expect(review.reading.status).toBe("error");
    expect(review.reading.model.error).toBe("http_error");
    expect(review.reading.model.fallbackUsed).toBe(true);
  });

  it("a network failure is reported as an error reading, not thrown", async () => {
    const review = await readBookletViaServer([photo()], TODAY, async () => {
      throw new TypeError("network down");
    });
    expect(review.reading.status).toBe("error");
    expect(review.entries).toEqual([]);
  });

  it("an unsupported format is refused without sending anything", async () => {
    let sent = 0;
    const review = await readBookletViaServer([photo("scan.gif", "image/gif")], TODAY, async () => {
      sent += 1;
      return jsonResponse(okReading("scan.gif"));
    });
    expect(sent).toBe(0);
    expect(review.reading.status).toBe("error");
  });

  it("one photo not read among two: the whole booklet is an error, never a booklet with fewer doses", async () => {
    const review = await readBookletViaServer([photo("a.png"), photo("b.png")], TODAY, async (_url, init) => {
      const name = (JSON.parse(String(init?.body)) as { images: { name: string }[] }).images[0]!.name;
      return name === "a.png" ? jsonResponse(okReading(name)) : jsonResponse(unavailableReading([name], "timeout", "timeout"));
    });
    expect(review.reading.status).toBe("error");
  });

  it("another image format the browser can open is sent as JPEG", async () => {
    const calls: { mimeType: string; dataBase64: string }[] = [];
    const jpeg = new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" });
    const stubs = {
      createImageBitmap: async () => ({ width: 2, height: 1, close: () => undefined }),
      OffscreenCanvas: class {
        getContext() { return { fillRect: () => undefined, drawImage: () => undefined, fillStyle: "" }; }
        async convertToBlob() { return jpeg; }
      },
    };
    const saved = { createImageBitmap: globalThis.createImageBitmap, OffscreenCanvas: globalThis.OffscreenCanvas };
    Object.assign(globalThis, stubs);
    try {
      await readBookletViaServer([photo("scan.webp", "image/webp")], TODAY, async (_url, init) => {
        calls.push((JSON.parse(String(init?.body)) as { images: { mimeType: string; dataBase64: string }[] }).images[0]!);
        return jsonResponse(okReading("scan.webp"));
      });
    } finally {
      Object.assign(globalThis, saved);
    }
    expect(calls).toEqual([{ name: "scan.webp", mimeType: "image/jpeg", dataBase64: "/9j/" }]);
  });

  it("a photo with no vaccination table at all (a cover, another document) is an error, not a booklet without doses", async () => {
    const review = await readBookletViaServer([photo()], TODAY, async () => jsonResponse({ ...okReading("p1.png"), sectionsSeen: [] }));
    expect(review.reading.status).toBe("error");
  });

  it("no photo: an empty review", async () => {
    const review = await readBookletViaServer([], TODAY, async () => {
      throw new Error("must not be called");
    });
    expect(review.entries).toEqual([]);
    expect(review.reading.status).toBe("error");
  });
});
