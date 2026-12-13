import { unzipSync } from 'fflate';

export const ARCHIVE_CSV_NAME = 'MyTherapy Archive.csv';

export class LoadError extends Error {}

function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Raw file bytes (zip with "MyTherapy Archive.csv", or the csv itself) -> CSV text.
 * Synchronous on purpose: no web workers, so the CSP can stay strict.
 */
export function bytesToCsvText(bytes: Uint8Array): string {
  let csvBytes = bytes;
  if (isZip(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.csv') });
    } catch {
      throw new LoadError('Не вдалося розпакувати архів. Перевірте, що це zip-файл з експорту MyTherapy.');
    }
    const names = Object.keys(entries);
    const preferred = names.find((n) => n.split('/').pop() === ARCHIVE_CSV_NAME);
    const name = preferred ?? names[0];
    if (!name) throw new LoadError('В архіві немає CSV-файлу. Очікується «MyTherapy Archive.csv».');
    csvBytes = entries[name]!;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(csvBytes);
  } catch {
    throw new LoadError('Файл не схожий на текстовий CSV у кодуванні UTF-8.');
  }
}

/** Browser File -> CSV text. */
export async function fileToCsvText(file: Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  return bytesToCsvText(new Uint8Array(buf));
}
