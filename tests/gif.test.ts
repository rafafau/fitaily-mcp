import { describe, it, expect, beforeEach } from "vitest";
import { assertAllowedMediaUrl } from "../src/utils/gif.js";

describe("assertAllowedMediaUrl (SSRF guard)", () => {
  beforeEach(() => {
    process.env.FITAILY_PUBLIC_URL = "https://fitaily.com";
  });

  it("allows the public Fitaily host", () => {
    expect(assertAllowedMediaUrl("https://fitaily.com/uploads/exercises/gifs/0001.gif").host).toBe("fitaily.com");
  });

  it("rejects internal / arbitrary hosts", () => {
    expect(() => assertAllowedMediaUrl("http://backend:3001/uploads/x.gif")).toThrow();
    expect(() => assertAllowedMediaUrl("http://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => assertAllowedMediaUrl("https://evil.example/x.gif")).toThrow();
  });

  it("rejects non-http(s) schemes", () => {
    expect(() => assertAllowedMediaUrl("file:///etc/passwd")).toThrow();
  });
});
