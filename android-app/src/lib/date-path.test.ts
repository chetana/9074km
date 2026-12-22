import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	deriveTakenAt,
	isValidOffset,
	localDateTime,
	normalizeTimestampMs,
	parseExifDateTime,
	parseFilenameDateTime,
	timezoneOffsetString,
} from './date-path.ts'

const NOW = Date.parse('2026-12-20T12:00:00Z')

test('parseExifDateTime accepte le format EXIF et rejette les dates aberrantes', () => {
	assert.equal(parseExifDateTime('2024:03:15 14:22:33', NOW), '2024-03-15T14:22:33')
	assert.equal(parseExifDateTime('2024-03-15T14:22:33', NOW), '2024-03-15T14:22:33')
	assert.equal(parseExifDateTime('1989:12:31 23:59:59', NOW), null)
	assert.equal(parseExifDateTime('2024:02:30 10:00:00', NOW), null)
	assert.equal(parseExifDateTime('2099:01:01 00:00:00', NOW)?.slice(0, 4), undefined)
	assert.equal(parseExifDateTime('n’importe quoi', NOW), null)
})

test('parseFilenameDateTime lit IMG_/VID_ et la date seule', () => {
	assert.equal(parseFilenameDateTime('IMG_20240315_142233.jpg', NOW), '2024-03-15T14:22:33')
	assert.equal(parseFilenameDateTime('VID-2024-03-15-142233.mp4', NOW), '2024-03-15T14:22:33')
	assert.equal(parseFilenameDateTime('20240315.jpg', NOW), '2024-03-15T12:00:00')
	assert.equal(parseFilenameDateTime('photo.jpg', NOW), null)
})

test('deriveTakenAt priorise EXIF > nom > création > maintenant', () => {
	const exif = deriveTakenAt({ exifDateTime: '2024:03:15 14:22:33', exifOffset: '+07:00', filename: 'IMG_20200101_000000.jpg', creationTime: 1700000000, now: NOW })
	assert.deepEqual(exif, { takenAt: '2024-03-15T14:22:33', offset: '+07:00', day: '2024-03-15', source: 'exif' })

	const filename = deriveTakenAt({ exifDateTime: 'bad', filename: 'IMG_20240315_142233.jpg', creationTime: 1700000000, now: NOW })
	assert.equal(filename.source, 'filename')
	assert.equal(filename.day, '2024-03-15')
	assert.match(filename.offset, /^[+-]\d{2}:\d{2}$/)

	const creationMs = Date.UTC(2024, 2, 15, 10, 0, 0)
	const creation = deriveTakenAt({ filename: 'x.jpg', creationTime: creationMs, now: NOW })
	assert.equal(creation.source, 'creation')
	assert.equal(creation.takenAt, localDateTime(creationMs))
	assert.equal(creation.day, creation.takenAt.slice(0, 10))

	const now = deriveTakenAt({ filename: 'x.jpg', creationTime: null, now: NOW })
	assert.equal(now.source, 'now')
})

test('normalise secondes/ms et offset', () => {
	assert.equal(normalizeTimestampMs(1700000000), 1700000000000)
	assert.equal(normalizeTimestampMs(1700000000000), 1700000000000)
	assert.equal(normalizeTimestampMs(null), null)
	assert.equal(normalizeTimestampMs(-5), null)
	assert.equal(isValidOffset('+07:00'), true)
	assert.equal(isValidOffset('-12:30'), true)
	assert.equal(isValidOffset('+15:00'), false)
	assert.equal(isValidOffset('07:00'), false)
	assert.match(timezoneOffsetString(NOW), /^[+-]\d{2}:\d{2}$/)
})
