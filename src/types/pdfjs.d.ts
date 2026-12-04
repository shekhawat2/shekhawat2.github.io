declare module "pdfjs-dist/legacy/build/pdf.mjs" {
  // Minimal, safe typing to avoid explicit `any` in project linting.
  export function getDocument(src: string | object): { promise: Promise<unknown> };
  export const GlobalWorkerOptions: { workerSrc?: string };
  const _default: unknown;
  export default _default;
}
