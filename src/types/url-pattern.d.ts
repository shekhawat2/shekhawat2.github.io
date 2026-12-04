import type { URLPattern as EdgeRuntimeURLPattern } from "next/dist/compiled/@edge-runtime/primitives/url";

declare global {
  type URLPattern = EdgeRuntimeURLPattern;
  type URLPatternInput = URLPatternInit | string;

  interface URLPatternOptions {
    ignoreCase?: boolean;
  }

  interface URLPatternInit {
    baseURL?: string;
    hash?: string;
    hostname?: string;
    password?: string;
    pathname?: string;
    port?: string;
    protocol?: string;
    search?: string;
    username?: string;
  }

  const URLPattern: {
    new (input: URLPatternInput, baseURL: string | URL, options?: URLPatternOptions): URLPattern;
    new (input?: URLPatternInput, options?: URLPatternOptions): URLPattern;
    prototype: URLPattern;
  };
}

export {};
