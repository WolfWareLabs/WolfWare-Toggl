import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import enTranslations from '../locales/en/common.json'
import mkTranslations from '../locales/mk/common.json'

const LANG_STORAGE_KEY = 'galop-lang'
const supportedLngs = ['en', 'mk'] as const

function getStoredLanguage(): string {
  if (typeof window === 'undefined') return 'en'
  const stored = localStorage.getItem(LANG_STORAGE_KEY)
  return stored && supportedLngs.includes(stored as (typeof supportedLngs)[number]) ? stored : 'en'
}

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: enTranslations,
      },
      mk: {
        translation: mkTranslations,
      },
    },
    lng: getStoredLanguage(),
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  })

i18n.on('languageChanged', (lng) => {
  if (typeof window !== 'undefined' && supportedLngs.includes(lng as (typeof supportedLngs)[number])) {
    localStorage.setItem(LANG_STORAGE_KEY, lng)
  }
})

export default i18n
