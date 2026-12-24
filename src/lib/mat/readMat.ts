import { inflate } from "pako";
import { File as H5File } from "jsfive";

export type MatVariables = Record<string, number[]>;

const MI_INT8 = 1;
const MI_UINT8 = 2;
const MI_INT16 = 3;
const MI_UINT16 = 4;
const MI_INT32 = 5;
const MI_UINT32 = 6;
const MI_SINGLE = 7;
const MI_DOUBLE = 9;
const MI_INT64 = 12;
const MI_UINT64 = 13;
const MI_MATRIX = 14;
const MI_COMPRESSED = 15;
const MI_UTF8 = 16;

const HDF_MAGIC = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a];

function findHdf(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length - HDF_MAGIC.length, 4096);
  for (let i = 0; i <= limit; i++) {
    let ok = true;
    for (let j = 0; j < HDF_MAGIC.length; j++) {
      if (bytes[i + j] !== HDF_MAGIC[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

function flattenNumeric(data: unknown): number[] | null {
  if (data == null) return null;
  if (ArrayBuffer.isView(data) && !(data instanceof DataView)) {
    return Array.from(data as unknown as ArrayLike<number>);
  }
  if (Array.isArray(data)) {
    if (data.length === 0) return [];
    if (typeof data[0] === "number") return data as number[];
    if (Array.isArray(data[0]) || ArrayBuffer.isView(data[0])) {
      const out: number[] = [];
      const walk = (node: unknown) => {
        if (typeof node === "number" && Number.isFinite(node)) {
          out.push(node);
          return;
        }
        if (ArrayBuffer.isView(node) && !(node instanceof DataView)) {
          out.push(...Array.from(node as unknown as ArrayLike<number>));
          return;
        }
        if (Array.isArray(node)) node.forEach(walk);
      };
      walk(data);
      return out.length ? out : null;
    }
  }
  return null;
}

function readHdf(bytes: Uint8Array): MatVariables {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const file = new H5File(copy);
  const out: MatVariables = {};
  for (const key of file.keys) {
    if (key.startsWith("#")) continue;
    try {
      const values = flattenNumeric(file.get(key).value);
      if (values && values.length > 0 && values.every((v) => Number.isFinite(v))) {
        out[key] = values;
      }
    } catch {
      // skip groups and unsupported MATLAB reference objects
    }
  }
  return out;
}

type Tag = { type: number; data: Uint8Array; next: number };

function readTag(view: DataView, bytes: Uint8Array, offset: number, le: boolean): Tag {
  const word = view.getUint32(offset, le);
  if ((word & 0xffff0000) !== 0) {
    const type = word & 0xffff;
    const nbytes = word >>> 16;
    return { type, data: bytes.subarray(offset + 4, offset + 4 + nbytes), next: offset + 8 };
  }
  const nbytes = view.getUint32(offset + 4, le);
  const dataStart = offset + 8;
  const pad = (8 - (nbytes % 8)) % 8;
  return { type: word, data: bytes.subarray(dataStart, dataStart + nbytes), next: dataStart + nbytes + pad };
}

function decodeNumbers(type: number, data: Uint8Array, le: boolean): number[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: number[] = [];
  if (type === MI_DOUBLE) {
    for (let i = 0; i + 8 <= data.length; i += 8) out.push(view.getFloat64(i, le));
  } else if (type === MI_SINGLE) {
    for (let i = 0; i + 4 <= data.length; i += 4) out.push(view.getFloat32(i, le));
  } else if (type === MI_INT32 || type === MI_UINT32) {
    for (let i = 0; i + 4 <= data.length; i += 4) {
      out.push(type === MI_INT32 ? view.getInt32(i, le) : view.getUint32(i, le));
    }
  } else if (type === MI_INT16 || type === MI_UINT16) {
    for (let i = 0; i + 2 <= data.length; i += 2) {
      out.push(type === MI_INT16 ? view.getInt16(i, le) : view.getUint16(i, le));
    }
  } else if (type === MI_INT8 || type === MI_UINT8) {
    for (let i = 0; i < data.length; i++) out.push(type === MI_INT8 ? view.getInt8(i) : data[i]);
  } else if (type === MI_INT64 || type === MI_UINT64) {
    for (let i = 0; i + 8 <= data.length; i += 8) {
      const big = type === MI_INT64 ? view.getBigInt64(i, le) : view.getBigUint64(i, le);
      out.push(Number(big));
    }
  }
  return out;
}

function decodeName(type: number, data: Uint8Array): string {
  if (type === MI_UTF8 || type === MI_INT8 || type === MI_UINT8) {
    return new TextDecoder().decode(data).replace(/\0/g, "");
  }
  return "";
}

function parseMatrix(bytes: Uint8Array, le: boolean, into: MatVariables) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const tags: Tag[] = [];
  while (offset + 8 <= bytes.length && tags.length < 6) {
    const tag = readTag(view, bytes, offset, le);
    if (tag.next <= offset) break;
    tags.push(tag);
    offset = tag.next;
  }
  if (tags.length < 4) return;
  const flags = tags[0].data;
  if (flags.length < 1) return;
  const klass = flags[le ? 0 : 3];
  if (klass < 6 || klass > 15) return;
  const name = decodeName(tags[2].type, tags[2].data).trim();
  if (!name) return;
  const values = decodeNumbers(tags[3].type, tags[3].data, le);
  if (values.length > 0) into[name] = values;
}

function parseLevel5(bytes: Uint8Array): MatVariables {
  if (bytes.length < 128 || !bytes.subarray(0, 6).every((b, i) => b === "MATLAB".charCodeAt(i))) {
    throw new Error("不是 MATLAB .mat 文件");
  }
  const endian = String.fromCharCode(bytes[126], bytes[127]);
  const le = endian === "IM";
  if (!le && endian !== "MI") throw new Error("无法识别 .mat 字节序");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: MatVariables = {};
  let offset = 128;
  while (offset + 8 <= bytes.length) {
    const tag = readTag(view, bytes, offset, le);
    if (tag.next <= offset || tag.type === 0) break;
    if (tag.type === MI_COMPRESSED) {
      const inflated = inflate(tag.data);
      const inner = new DataView(inflated.buffer, inflated.byteOffset, inflated.byteLength);
      const matrix = readTag(inner, inflated, 0, le);
      if (matrix.type === MI_MATRIX) parseMatrix(matrix.data, le, out);
    } else if (tag.type === MI_MATRIX) {
      parseMatrix(tag.data, le, out);
    }
    offset = tag.next;
  }
  return out;
}

export function readMatBuffer(buffer: ArrayBuffer): MatVariables {
  const bytes = new Uint8Array(buffer);
  const hdfAt = findHdf(bytes);
  if (hdfAt >= 0) {
    const vars = readHdf(bytes.subarray(hdfAt));
    if (Object.keys(vars).length > 0) return vars;
  }
  if (bytes.length >= 128 && bytes[0] === 0x4d) {
    const vars = parseLevel5(bytes);
    if (Object.keys(vars).length > 0) return vars;
  }
  throw new Error("没有读到数值变量。请确认是 Lumerical matlabsave 的 .mat。");
}

export function parseFileName(fileName: string): Record<string, number> {
  const base = fileName.replace(/\.(mat|csv|txt|dat)$/i, "").replace(/_spectrum$/i, "").replace(/^data_/i, "").normalize("NFKC");
  const out: Record<string, number> = {};
  const paren = /([A-Za-zΔδ][\wΔδ]*)\s*[（(]\s*(-?\d+(?:\.\d+)?)\s*[）)]/g;
  let match: RegExpExecArray | null;
  while ((match = paren.exec(base))) {
    const raw = match[1];
    const key = raw === "Δ" || raw === "δ" ? "delta" : raw;
    out[key] = Number(match[2]);
  }
  if (Object.keys(out).length > 0) return out;

  const leading = base.match(/^(?:Δ|δ)\s*[（(]\s*(-?\d+(?:\.\d+)?)/);
  if (leading) out.delta = Number(leading[1]);

  const bare = /(?:^|_)([A-Za-z]+)(-?\d+(?:\.\d+)?)(?=_|$)/g;
  const bag: Record<string, number[]> = {};
  while ((match = bare.exec(base))) {
    const key = match[1];
    (bag[key] ??= []).push(Number(match[2]));
  }
  for (const [key, values] of Object.entries(bag)) {
    const unique = [...new Set(values)];
    if (unique.length === 1) out[key] = unique[0];
  }
  return out;
}
