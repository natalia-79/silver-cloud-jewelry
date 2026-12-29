// setup is shared; guard browser-only operations for Node integration tests.
import { afterEach, beforeEach } from "vitest";

beforeEach(() => {
  if (typeof localStorage !== "undefined") localStorage.clear();
  if (typeof window !== "undefined") window.location.hash = "";
});
afterEach(async () => {
  if (typeof document !== "undefined") {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
  }
});
