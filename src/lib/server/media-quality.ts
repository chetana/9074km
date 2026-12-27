// Mesures d'une photo avec sharp (déjà en dépendance). Une seule lecture par image, résultat mis en cache en base.
import sharp from 'sharp'
import { dHash, laplacianVariance, type PhotoMetrics } from '$lib/photo-quality'

export async function analyzeImage(buf: Buffer): Promise<Omit<PhotoMetrics, 'path'>> {
  const meta = await sharp(buf).metadata()
  const turned = (meta.orientation ?? 1) >= 5 // EXIF 5-8 : largeur et hauteur affichées inversées
  const { data, info } = await sharp(buf)
    .rotate()
    .flatten({ background: '#fff' })
    .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const small = await sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } })
    .resize(9, 8, { fit: 'fill' })
    .toColourspace('b-w')
    .raw()
    .toBuffer()
  return {
    dhash: dHash(small),
    sharpness: laplacianVariance(data, info.width, info.height),
    brightness: data.reduce((n, v) => n + v, 0) / data.length,
    width: (turned ? meta.height : meta.width) ?? 0,
    height: (turned ? meta.width : meta.height) ?? 0,
    bytes: buf.length,
  }
}
