import type { PDFPageProxy } from 'pdfjs-dist';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const OPS = pdfjsLib.OPS;

export interface ExtractedImage {
  name: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  kind: number;
}

/**
 * Extracts embedded images from a PDF page
 */
export async function extractImagesFromPage(
  page: PDFPageProxy,
  operatorList: { fnArray: number[]; argsArray: unknown[][] }
): Promise<ExtractedImage[]> {
  const images: ExtractedImage[] = [];
  const seenImages = new Set<string>();
  
  const { fnArray, argsArray } = operatorList;
  
  for (let i = 0; i < fnArray.length; i++) {
    if (fnArray[i] === OPS.paintImageXObject) {
      const [imgName, width, height] = argsArray[i] as [string, number, number];
      
      // Skip already processed images
      if (seenImages.has(imgName)) continue;
      seenImages.add(imgName);
      
      try {
        // Get image data from page objects
        const imgData = await new Promise<ExtractedImage | null>((resolve) => {
          page.objs.get(imgName, (data: any) => {
            if (data && data.data) {
              resolve({
                name: imgName,
                width: data.width,
                height: data.height,
                data: data.data,
                kind: data.kind,
              });
            } else {
              resolve(null);
            }
          });
        });
        
        if (imgData) {
          images.push(imgData);
        }
      } catch (err) {
        // Image extraction failed, continue
      }
    }
  }
  
  return images;
}

/**
 * Converts RGBA image data to PNG buffer
 */
export function imageToPngBuffer(image: ExtractedImage): Buffer {
  // Create PNG file manually (simple implementation)
  const { width, height, data } = image;
  
  // PNG signature
  const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  
  // IHDR chunk
  const ihdr = createIHDR(width, height);
  
  // IDAT chunk (raw image data, compressed)
  const idat = createIDAT(width, height, data);
  
  // IEND chunk
  const iend = createIEND();
  
  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createIHDR(width: number, height: number): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data.writeUInt8(8, 8);   // bit depth
  data.writeUInt8(6, 9);   // color type (RGBA)
  data.writeUInt8(0, 10);  // compression
  data.writeUInt8(0, 11);  // filter
  data.writeUInt8(0, 12);  // interlace
  
  return createChunk('IHDR', data);
}

function createIDAT(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const { deflateSync } = require('zlib');
  
  // Add filter byte (0 = no filter) at start of each row
  const rowSize = width * 4;
  const filtered = Buffer.alloc(height * (1 + rowSize));
  
  for (let y = 0; y < height; y++) {
    filtered[y * (rowSize + 1)] = 0; // filter byte
    for (let x = 0; x < rowSize; x++) {
      filtered[y * (rowSize + 1) + 1 + x] = rgba[y * rowSize + x];
    }
  }
  
  const compressed = deflateSync(filtered);
  return createChunk('IDAT', compressed);
}

function createIEND(): Buffer {
  return createChunk('IEND', Buffer.alloc(0));
}

function createChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = crc32(Buffer.concat([typeBuffer, data]));
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc, 0);
  
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

// CRC32 for PNG
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  const table = getCRC32Table();
  
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  }
  
  return (crc ^ 0xffffffff) >>> 0;
}

let crcTable: number[] | null = null;
function getCRC32Table(): number[] {
  if (crcTable) return crcTable;
  
  crcTable = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c;
  }
  return crcTable;
}

/**
 * Checks if page has embedded images worth extracting
 */
export function hasImages(operatorList: { fnArray: number[] }): boolean {
  for (const op of operatorList.fnArray) {
    if (op === OPS.paintImageXObject) {
      return true;
    }
  }
  return false;
}
