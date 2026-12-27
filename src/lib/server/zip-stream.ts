// ZIP écrit en flux, sans dépendance : deflate niveau 0 (les photos/vidéos sont déjà compressées) + descripteurs de
// données, donc aucun fichier n'est chargé en entier. Pas de ZIP64 : l'appelant limite à 2 Go et 65 535 entrées.
import { Readable } from 'node:stream'
import { crc32, createDeflateRaw } from 'node:zlib'

export interface ZipEntry {
  name: string
  date: Date // champs UTC = heure murale à afficher
  open: () => Promise<AsyncIterable<Uint8Array> | Iterable<Uint8Array>>
}

const FLAGS = 0x0808 // descripteur après les données + noms UTF-8

const dosTime = (d: Date) => (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1)
const dosDate = (d: Date) => ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()

function record(fields: [number, 2 | 4][], tail?: Buffer): Buffer {
  const b = Buffer.alloc(fields.reduce((n, [, s]) => n + s, 0))
  let o = 0
  for (const [v, s] of fields) o = s === 2 ? b.writeUInt16LE(v, o) : b.writeUInt32LE(v >>> 0, o)
  return tail ? Buffer.concat([b, tail]) : b
}

export async function* zipChunks(entries: ZipEntry[]): AsyncGenerator<Buffer> {
  const central: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    const time = dosTime(e.date)
    const day = dosDate(e.date)
    const at = offset
    const local = record([[0x04034b50, 4], [20, 2], [FLAGS, 2], [8, 2], [time, 2], [day, 2], [0, 4], [0, 4], [0, 4], [name.length, 2], [0, 2]], name)
    offset += local.length
    yield local

    let crc = 0
    let size = 0
    let packed = 0
    const source = await e.open()
    const input = Readable.from((async function* () {
      for await (const chunk of source) {
        crc = crc32(chunk, crc)
        size += chunk.length
        yield chunk
      }
    })())
    const deflate = createDeflateRaw({ level: 0 })
    input.on('error', (err) => deflate.destroy(err))
    try {
      for await (const out of input.pipe(deflate)) {
        packed += (out as Buffer).length
        yield out as Buffer
      }
    } finally {
      input.destroy() // téléchargement interrompu : on lâche aussi la lecture S3
    }
    const descriptor = record([[0x08074b50, 4], [crc, 4], [packed, 4], [size, 4]])
    yield descriptor
    offset += packed + descriptor.length
    central.push(record([[0x02014b50, 4], [20, 2], [20, 2], [FLAGS, 2], [8, 2], [time, 2], [day, 2], [crc, 4], [packed, 4], [size, 4],
      [name.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]], name))
  }
  const dir = Buffer.concat(central)
  yield dir
  yield record([[0x06054b50, 4], [0, 2], [0, 2], [central.length, 2], [central.length, 2], [dir.length, 4], [offset, 4], [0, 2]])
}

export const zipStream = (entries: ZipEntry[]) =>
  Readable.toWeb(Readable.from(zipChunks(entries), { objectMode: false })) as ReadableStream<Uint8Array>
