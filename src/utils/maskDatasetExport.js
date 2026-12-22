const UINT16_MAX = 0xffff
const UINT32_MAX = 0xffffffff
const ZIP_UTF8_FLAG = 0x0800
const ZIP_VERSION = 20
const ZIP_DATE_1980_01_01 = 0x0021

const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let remainder = value
  for (let bit = 0; bit < 8; bit += 1) {
    remainder =
      remainder & 1 ? 0xedb88320 ^ (remainder >>> 1) : remainder >>> 1
  }
  return remainder >>> 0
})

function writeUint16(view, offset, value) {
  view.setUint16(offset, value, true)
}

function writeUint32(view, offset, value) {
  view.setUint32(offset, value, true)
}

async function getCrc32(blob) {
  let remainder = 0xffffffff
  const reader = blob.stream().getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      for (const byte of value) {
        remainder = CRC32_TABLE[(remainder ^ byte) & 0xff] ^ (remainder >>> 8)
      }
    }
  } finally {
    reader.releaseLock()
  }
  return (remainder ^ 0xffffffff) >>> 0
}

function createLocalHeader(nameBytes, crc32, size) {
  const header = new Uint8Array(30)
  const view = new DataView(header.buffer)
  writeUint32(view, 0, 0x04034b50)
  writeUint16(view, 4, ZIP_VERSION)
  writeUint16(view, 6, ZIP_UTF8_FLAG)
  writeUint16(view, 8, 0)
  writeUint16(view, 10, 0)
  writeUint16(view, 12, ZIP_DATE_1980_01_01)
  writeUint32(view, 14, crc32)
  writeUint32(view, 18, size)
  writeUint32(view, 22, size)
  writeUint16(view, 26, nameBytes.length)
  writeUint16(view, 28, 0)
  return header
}

function createCentralHeader(nameBytes, crc32, size, localOffset) {
  const header = new Uint8Array(46)
  const view = new DataView(header.buffer)
  writeUint32(view, 0, 0x02014b50)
  writeUint16(view, 4, ZIP_VERSION)
  writeUint16(view, 6, ZIP_VERSION)
  writeUint16(view, 8, ZIP_UTF8_FLAG)
  writeUint16(view, 10, 0)
  writeUint16(view, 12, 0)
  writeUint16(view, 14, ZIP_DATE_1980_01_01)
  writeUint32(view, 16, crc32)
  writeUint32(view, 20, size)
  writeUint32(view, 24, size)
  writeUint16(view, 28, nameBytes.length)
  writeUint16(view, 30, 0)
  writeUint16(view, 32, 0)
  writeUint16(view, 34, 0)
  writeUint16(view, 36, 0)
  writeUint32(view, 38, 0)
  writeUint32(view, 42, localOffset)
  return header
}

function createEndRecord(entryCount, centralSize, centralOffset) {
  const record = new Uint8Array(22)
  const view = new DataView(record.buffer)
  writeUint32(view, 0, 0x06054b50)
  writeUint16(view, 4, 0)
  writeUint16(view, 6, 0)
  writeUint16(view, 8, entryCount)
  writeUint16(view, 10, entryCount)
  writeUint32(view, 12, centralSize)
  writeUint32(view, 16, centralOffset)
  writeUint16(view, 20, 0)
  return record
}

/** Create a ZIP archive using stored entries; PNG files are already compressed. */
export async function buildMaskZip(entries) {
  if (entries.length > UINT16_MAX) {
    throw new Error('Mask 数量超过 ZIP 格式上限，请分批导出')
  }

  const localParts = []
  const centralParts = []
  let localOffset = 0

  for (const entry of entries) {
    const nameBytes = new TextEncoder().encode(entry.name)
    const size = Number(entry.blob.size)
    if (nameBytes.length > UINT16_MAX || size > UINT32_MAX) {
      throw new Error(`文件超出 ZIP 格式限制：${entry.name}`)
    }
    const crc32 = await getCrc32(entry.blob)
    const header = createLocalHeader(nameBytes, crc32, size)
    localParts.push(header, nameBytes, entry.blob)
    centralParts.push(
      createCentralHeader(nameBytes, crc32, size, localOffset),
      nameBytes,
    )
    localOffset += header.length + nameBytes.length + size
    if (localOffset > UINT32_MAX) {
      throw new Error('批量 Mask 总大小超过 ZIP 格式上限，请分批导出')
    }
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  if (centralSize > UINT32_MAX) {
    throw new Error('ZIP 文件索引超出格式限制')
  }
  const endRecord = createEndRecord(
    entries.length,
    centralSize,
    localOffset,
  )
  return new Blob(
    [...localParts, ...centralParts, endRecord],
    { type: 'application/zip' },
  )
}
