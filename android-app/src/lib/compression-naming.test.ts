import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allocateRemotePath, replaceExtension, sanitizeFilename } from './crypto-hash.ts'
import {
	PHOTO_QUALITY,
	buildImageCompressOptions,
	buildVideoCompressOptions,
	computeVideoMaxSize,
	shouldSkipImageCompression,
} from './compression.ts'

test('compression photo : mêmes règles que le web (1600 px max, q0.75, skip <500 Ko et GIF)', () => {
	assert.equal(shouldSkipImageCompression('IMG.jpg', 499_999), true)
	assert.equal(shouldSkipImageCompression('IMG.jpg', 500_000), false)
	assert.equal(shouldSkipImageCompression('anim.GIF', 2_000_000), true)

	const landscape = buildImageCompressOptions(4000, 3000)
	assert.deepEqual(landscape, { compressionMethod: 'manual', maxWidth: 1600, maxHeight: 1600, quality: PHOTO_QUALITY, output: 'jpg', returnableOutputType: 'uri' })
	const small = buildImageCompressOptions(800, 600)
	assert.equal(small.maxWidth, 800)
	assert.equal(small.maxHeight, 600)
	const portrait = buildImageCompressOptions(900, 2400)
	assert.equal(portrait.maxWidth, 900)
	assert.equal(portrait.maxHeight, 1600)
})

test('vidéo : vise 480 px sur le petit côté sans agrandir', () => {
	assert.equal(computeVideoMaxSize(1920, 1080), 852) // 480 * 1920/1080 = 853.3 → 852 pair
	assert.equal(computeVideoMaxSize(1080, 1920), 852)
	assert.equal(computeVideoMaxSize(640, 360), 640) // déjà plus petit : pas d’agrandissement
	assert.equal(computeVideoMaxSize(0, 0), 854)
	const opts = buildVideoCompressOptions(1920, 1080)
	assert.deepEqual(opts, { compressionMethod: 'manual', bitrate: 1_000_000, maxSize: 852, preserveMetadata: true, stripAudio: false })
})

test('sanitizeFilename retire chemins et caractères interdits', () => {
	assert.equal(sanitizeFilename('../../etc/passwd.jpg', 'media', '.jpg'), '_._etc_passwd.jpg')
	assert.equal(sanitizeFilename('photo été (1).jpeg', 'media', '.jpg'), 'photo été (1).jpeg')
	assert.equal(sanitizeFilename('', 'IMG_42', '.jpg'), 'IMG_42.jpg')
	assert.equal(sanitizeFilename('..', 'media', '.jpg'), 'media.jpg')
	assert.equal(sanitizeFilename('sans-extension', 'media', '.jpg'), 'sans-extension.jpg'.replace('sans-extension', 'sans-extension'))
	assert.equal(replaceExtension('IMG_1.PNG', '.jpg'), 'IMG_1.jpg')
})

test('allocateRemotePath range YYYY/MM/DD et suffixe les doublons', () => {
	const used = new Set<string>(['2024/03/15/IMG_20240315_142233.jpg'])
	const first = allocateRemotePath({ day: '2024-03-15', filename: 'IMG_20240315_142233.jpg', assetId: 'content://media/external/images/media/123456', usedPaths: new Set() })
	assert.equal(first, '2024/03/15/IMG_20240315_142233.jpg')
	const dup = allocateRemotePath({ day: '2024-03-15', filename: 'IMG_20240315_142233.jpg', assetId: 'content://media/external/images/media/123456', usedPaths: used })
	assert.equal(dup, '2024/03/15/IMG_20240315_142233-123456.jpg')
	used.add(dup)
	const dup2 = allocateRemotePath({ day: '2024-03-15', filename: 'IMG_20240315_142233.jpg', assetId: '...123456', usedPaths: used })
	assert.equal(dup2, '2024/03/15/IMG_20240315_142233-123456-2.jpg')
	const badDay = allocateRemotePath({ day: 'nope', filename: 'a.jpg', assetId: 'x', usedPaths: new Set() })
	assert.equal(badDay, '1970/01/01/a.jpg')
})
