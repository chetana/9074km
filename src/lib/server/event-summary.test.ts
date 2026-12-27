import { describe, expect, it } from 'vitest'
import { buildFacts, inputsHash, templateSummary, buildSummaryPrompt, parseSummaryFr, khSummaryOk, fixKhMoments } from './event-summary'
import { EVENT } from './event-summary.fixture'
import type { SharedEvent } from './share-store'

const m = (path: string, takenAt: string | null = null) => ({ path, day: path.split('/').slice(0, 3).join('-'), takenAt })

describe('buildFacts', () => {
  it('ne contient que les métadonnées exactes', () => {
    expect(buildFacts(EVENT)).toEqual({
      nom: 'Balade', date: 'samedi 26 décembre 2026', lieu: 'La Défense', photos: 2, videos: 1,
      jours: 1, jours_avec_medias: 1, moments: ['matin', 'après-midi'], couverture: 'prise le samedi 26 décembre, après-midi',
    })
  })
  it('sans heures EXIF suffisantes : ni moment ni heure de couverture', () => {
    const f = buildFacts({ ...EVENT, media: [m('2026/12/26/a.jpg', '2026-12-26T09:10:00'), m('2026/12/26/b.jpg'), m('2026/12/26/d.jpg')] })
    expect(f.moments).toBeUndefined()
    expect(f.couverture).toBeUndefined()
  })
  it('plusieurs jours', () => {
    const f = buildFacts({ ...EVENT, place: null, dates: { start: '2026-12-25', end: '2026-12-27' } })
    expect(f).toMatchObject({ date: 'du vendredi 25 décembre 2026 au dimanche 27 décembre 2026', jours: 3 })
    expect(f.lieu).toBeUndefined()
  })
})

describe('inputsHash', () => {
  it('stable, et change avec le nombre de médias, la date, le lieu et le nom', () => {
    const h = (e: SharedEvent) => inputsHash(buildFacts(e), e.names.kh)
    expect(h(EVENT)).toBe(h({ ...EVENT }))
    for (const changed of [
      { ...EVENT, media: EVENT.media.slice(1) },
      { ...EVENT, dates: { start: '2026-12-26', end: '2026-12-27' } },
      { ...EVENT, place: 'Paris' },
      { ...EVENT, names: { ...EVENT.names, fr: 'Sortie' } },
      { ...EVENT, names: { ...EVENT.names, kh: 'ផ្សេង' } },
    ]) expect(h(changed)).not.toBe(h(EVENT))
  })
})

describe('templateSummary (repli sans IA)', () => {
  it('une journée', () => {
    expect(templateSummary(EVENT)).toEqual({
      fr: 'Le samedi 26 décembre 2026, « Balade » à La Défense\u00a0: 2 photos et 1 vidéo sur une journée.',
      kh: 'នៅថ្ងៃសៅរ៍ 26 ធ្នូ 2026 «ការដើរលេង» នៅ La Défense៖ រូបភាព 2 និងវីដេអូ 1 ក្នុងរយៈពេលមួយថ្ងៃ។',
    })
  })
  it('plusieurs jours, sans lieu ni vidéo', () => {
    const t = templateSummary({ ...EVENT, place: null, dates: { start: '2026-12-25', end: '2026-12-27' }, media: [EVENT.media[0]] })
    expect(t.fr).toBe('Du vendredi 25 décembre 2026 au dimanche 27 décembre 2026, « Balade »\u00a0: 1 photo sur 3 jours.')
    expect(t.kh).toContain('3 ថ្ងៃ')
    expect(t.kh).not.toContain('វីដេអូ')
  })
})

describe('buildSummaryPrompt', () => {
  it('interdit d’inventer, impose le format et transmet les faits exacts', () => {
    const { system, user } = buildSummaryPrompt(buildFacts(EVENT))
    expect(system).toMatch(/n'invente/i)
    expect(system).toContain('2 à 4 phrases')
    expect(system).toMatch(/pas de liste/i)
    expect(system).toContain('Tu ignores qui était présent')
    expect(system).not.toContain('familial')
    expect(JSON.parse(user.slice(user.indexOf('{')))).toEqual(buildFacts(EVENT))
  })
})

describe('parseSummaryFr (anti-invention)', () => {
  const facts = buildFacts(EVENT)
  const ok = 'Le samedi 26 décembre 2026, une balade à La Défense. On en garde 2 photos et 1 vidéo.'
  const j = (resume: string) => JSON.stringify({ resume })
  it('accepte un résumé fidèle', () => expect(parseSummaryFr(j(ok), facts)).toBe(ok))
  it.each([
    ['nombre inventé', 'Une balade à La Défense. On en garde 48 photos.'],
    ['météo inventée', 'Une balade à La Défense sous le soleil. On en garde 2 photos.'],
    ['personnes inventées', 'Une balade à La Défense entre amis. On en garde 2 photos.'],
    ['liste', '- Balade à La Défense.\n- 2 photos.'],
    ['une seule phrase', 'Une balade à La Défense.'],
    ['cinq phrases', 'A balade. B balade. C balade. D balade. E balade à La Défense.'],
    ['trop long', `${'Une très longue balade '.repeat(30)}. Fin.`],
  ])('rejette : %s', (_l, text) => expect(parseSummaryFr(j(text), facts)).toBeNull())
  it('rejette un JSON cassé ou vide', () => {
    expect(parseSummaryFr('pas du json', facts)).toBeNull()
    expect(parseSummaryFr('{}', facts)).toBeNull()
  })
  it('un mot présent dans le nom reste permis', () => {
    const f = { ...facts, nom: 'Repas de famille' }
    expect(parseSummaryFr(j('Un repas de famille à La Défense. On en garde 2 photos.'), f)).not.toBeNull()
  })
})

describe('khSummaryOk (garde-fous khmers)', () => {
  const fr = 'Le 26 décembre, une balade. On en garde 2 photos.'
  it('accepte chiffres arabes ou khmers', () => {
    expect(khSummaryOk(fr, 'ថ្ងៃទី26 ខែធ្នូ មានការដើរលេង។ យើងរក្សាទុករូបភាព 2 សន្លឹក។')).toBe(true)
    expect(khSummaryOk(fr, 'ថ្ងៃទី២៦ ខែធ្នូ មានការដើរលេង។ យើងរក្សាទុករូបភាព ២ សន្លឹក។')).toBe(true)
  })
  it('un nom propre latin collé à la ponctuation khmère reste permis', () => {
    const kh = 'ថ្ងៃទី26 ខែធ្នូ មានការដើរលេងនៅ La Défense។ យើងរក្សាទុករូបភាព 2 សន្លឹក។'
    expect(khSummaryOk(fr, kh, ['La Défense'])).toBe(true)
    expect(khSummaryOk(fr, kh)).toBe(false)
  })
  it.each([
    ['vide', ''],
    ['resté en français', fr],
    ['nombre perdu', 'ថ្ងៃទី26 ខែធ្នូ មានការដើរលេង។ យើងរក្សាទុករូបភាព។'],
    ['script étranger', 'ថ្ងៃទី26 ខែធ្នូ មានការដើរលេង 2 เดินเล่น។'],
    ['répétition', `26 2 ${'ដើរលេង '.repeat(6)}`],
  ])('rejette : %s', (_l, kh) => expect(khSummaryOk(fr, kh)).toBe(false))
})

describe('fixKhMoments', () => {
  it('« après-midi » sans « soir » : jamais traduit par le soir', () => {
    expect(fixKhMoments('du matin à l’après-midi', 'ពីព្រឹកដល់ល្ងាច')).toBe('ពីព្រឹកដល់រសៀល')
    expect(fixKhMoments('l’après-midi et le soir', 'រសៀល និងល្ងាច')).toBe('រសៀល និងល្ងាច')
    expect(fixKhMoments('le soir', 'ពេលល្ងាច')).toBe('ពេលល្ងាច')
  })
})
