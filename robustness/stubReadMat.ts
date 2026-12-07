// Test stub: spectra are passed as JSON in the buffer instead of a .mat file.
// File-name parsing is the unchanged function from the repository.
export { parseFileName } from "../src/lib/mat/readMat";
export function readMatBuffer(buffer: ArrayBuffer): Record<string, number[]> {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer)));
}
