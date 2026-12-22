import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildMediaItem, contentTypeFor, mergeMeta, parseExifMap } from './media-meta.ts'

test('parseExifMap lit EXIF plat Android, imbriqué iOS et GPS décimal', () => {
	const flat = parseExifMap({
		DateTimeOriginal: '2024:03:15 14:22:33',
		OffsetTimeOriginal: '+07:00',
		Make: 'Google',
		Model: 'Pixel 9',
		GPSLatitude: '11.5564',
		GPSLatitudeRef: 'N',
		GPSLongitude: '104.9282',
		GPSLongitudeRef: 'E',
	})
	assert.deepEqual(flat, {
		dateTimeOriginal: '2024:03:15 14:22:33',
		offset: '+07:00',
		lat: 11.5564,
		lng: 104.9282,
		make: 'Google',
		model: 'Pixel 9',
	})

	const nested = parseExifMap({
		TIFF: { DateTimeOriginal: '2023:01:02 03:04:05', Make: 'Apple', Model: 'iPhone' },
		GPS: { Latitude: 35.6762, Longitude: 139.6503, GPSLatitudeRef: 'S', GPSLongitudeRef: 'W' },
	})
	assert.equal(nested.dateTimeOriginal, '2023:01:02 03:04:05')
	assert.equal(nested.make, 'Apple')
	assert.equal(nested.lat, -35.6762)
	assert.equal(nested.lng, -139.6503)
})

test('parseExifMap tolère null, valeurs absurdes et fallback location', () => {
	const empty = parseExifMap(null)
	assert.equal(empty.lat, null)
	const outOfRange = parseExifMap({ GPSLatitude: 200, GPSLongitude: 10 })
	assert.equal(outOfRange.lat, null)
	const fallback = parseExifMap({}, { latitude: 48.8566, longitude: 2.3522 })
	assert.equal(fallback.lat, 48.8566)
	assert.equal(fallback.lng, 2.3522)
})

test('buildMediaItem suit le contrat parseMediaBatch (clés autorisées, bornes)', () => {
	const item = buildMediaItem({
		path: '2024/03/15/IMG_1.jpg',
		size: 123_456,
		takenAt: '2024-03-15T14:22:33',
		takenOffset: '+07:00',
		lat: 11.5564123,
		lng: 104.9282123,
		make: 'Google',
		model: 'Pixel 9',
	})
	assert.deepEqual(item, {
		path: '2024/03/15/IMG_1.jpg',
		size: 123_456,
		takenAt: '2024-03-15T14:22:33',
		takenOffset: '+07:00',
		lat: 11.556412,
		lng: 104.928212,
		make: 'Google',
		model: 'Pixel 9',
	})
	// clés invalides ignorées
	const partial = buildMediaItem({ path: '2024/03/15/a.jpg', size: 10, takenAt: 'bad', takenOffset: 'bad', lat: 48, lng: null })
	assert.deepEqual(partial, { path: '2024/03/15/a.jpg', size: 10 })
	assert.equal(buildMediaItem({ path: '../etc/passwd', size: 10 }), null)
	assert.equal(buildMediaItem({ path: '2024/03/15/a.jpg', size: 0 }), null)
	assert.equal(buildMediaItem({ path: '2024/03/15/a.jpg', size: 1.5 }), null)
})

test('mergeMeta conserve les autres fichiers et écrase le sien', () => {
	const merged = mergeMeta({ 'other.jpg': 'Lys', 'old.jpg': 'Chet' }, 'new.jpg', 'Chet')
	assert.deepEqual(merged, { 'other.jpg': 'Lys', 'old.jpg': 'Chet', 'new.jpg': 'Chet' })
	assert.deepEqual(mergeMeta({}, 'new.jpg', 'Lys'), { 'new.jpg': 'Lys' })
	assert.deepEqual(mergeMeta(null, 'new.jpg', ''), { 'new.jpg': 'Chet' })
})

test('contentTypeFor mappe les extensions connues', () => {
	assert.equal(contentTypeFor('a.JPG'), 'image/jpeg')
	assert.equal(contentTypeFor('a.heic'), 'image/heic')
	assert.equal(contentTypeFor('a.MOV'), 'video/quicktime')
	assert.equal(contentTypeFor('a.bin', 'video'), 'video/mp4')
})
