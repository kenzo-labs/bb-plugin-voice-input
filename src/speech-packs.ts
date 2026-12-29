// TinyASR 8bdecc4d. Only these pinned packages can be downloaded.
// Names are endonyms, grouped by the file that supplies each recognition tag.
export type SpeechPack = { id: string; hash: string; bytes: number; names: Record<string, string> };
export const speechPacks: SpeechPack[] = [
  { id: "en-ru-uk", hash: "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53", bytes: 33400935,
    names: {"en": "English", "ru": "Русский", "uk": "Українська"} },
  { id: "en-es-it-pt", hash: "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20", bytes: 32201841,
    names: {"es": "Español", "it": "Italiano", "pt": "Português"} },
  { id: "uz", hash: "525696fb30a35ca5adb5615faec55553f451b9c2aa5401b33fa15bec2ae833b6", bytes: 34192850,
    names: {"uz-Latn": "Oʻzbekcha", "uz-Latin-Russian": "Oʻzbekcha + Русский", "uz-Cyrl": "Ўзбекча"} },
  { id: "fa", hash: "aaec798b1752cac92070a21f76ade1eb5773d118990345006f92891978a81514", bytes: 35815700,
    names: {"fa": "فارسی"} },
  { id: "en-km", hash: "3c967ecf85208ef859f8610084df306b844f01a82f072aeda1413f960774d590", bytes: 30127841,
    names: {"km": "ខ្មែរ"} },
  { id: "ar", hash: "5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4", bytes: 31288207,
    names: {"ar": "العربية", "ar-EG": "العربية (مصر)", "ar-Levantine": "العربية (الشام)", "ar-Gulf": "العربية (الخليج)", "ar-IQ": "العربية (العراق)", "ar-MA": "العربية (المغرب)", "ar-DZ": "العربية (الجزائر)", "ar-TN": "العربية (تونس)", "ar-LY": "العربية (ليبيا)", "ar-SD": "العربية (السودان)", "ar-YE": "العربية (اليمن)", "ar-MR": "العربية (موريتانيا)"} },
  { id: "id-ms", hash: "6182c427226c7ac59e92690fb86cde8414eba8ecb41af1d048bfb19d0e552756", bytes: 31307751,
    names: {"id": "Bahasa Indonesia", "ms": "Bahasa Melayu"} },
  { id: "fr-de", hash: "bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226", bytes: 32274593,
    names: {"fr": "Français", "de": "Deutsch"} },
  { id: "zh", hash: "5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea", bytes: 37248441,
    names: {"zh-Hans": "简体中文", "zh-Hant": "繁體中文"} },
  { id: "tr-az", hash: "84120b4649fa4d0d44888ef149d03cac9e4cdfd895d3dd17739f07cc63c85f67", bytes: 31313514,
    names: {"tr": "Türkçe", "az": "Azərbaycan dili"} },
  { id: "hi-mr-ur", hash: "5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840", bytes: 31845599,
    names: {"hi": "हिन्दी", "hi-Deva": "हिन्दी (देवनागरी)", "mr": "मराठी", "mr-Deva": "मराठी (देवनागरी)", "ur": "اردو"} },
  { id: "pl-cs-sk", hash: "571550b959e5214de3d8426db75cf108eda63bb532795200c32f0838fbb91849", bytes: 31813790,
    names: {"pl": "Polski", "cs": "Čeština", "sk": "Slovenčina"} },
  { id: "bg-sr-hr-bs-sl-mk", hash: "633afa5ce0d5f8395bf340c40d74135e8c688e9039d7a29b2f3793ceb1fe55a9", bytes: 36792926,
    names: {"bg": "Български", "sr": "Српски", "sr_latn": "Srpski", "hr": "Hrvatski", "bs": "Bosanski", "sl": "Slovenščina", "mk": "Македонски"} },
  { id: "ko", hash: "90628502ceb88b0d06f7d47a0d01f2a2c5be7ff5df940050c8a58837396a24f0", bytes: 37771646,
    names: {"ko": "한국어"} },
  { id: "vi", hash: "3181dd5e2382c447fb09e204b90dd43f5cf93d44dab32ee20bb2b162cee139bb", bytes: 36794081,
    names: {"vi": "Tiếng Việt"} },
  { id: "nl-sv-no-da-is-af", hash: "f3953e13b986071c11fc333ae6d9ca973fc0a67e9364fb5203e4ac7082e8d234", bytes: 38278216,
    names: {"nl": "Nederlands", "sv": "Svenska", "no-Bokmål": "Norsk bokmål", "no-Nynorsk": "Norsk nynorsk", "da": "Dansk", "is": "Íslenska", "af": "Afrikaans"} },
  { id: "ja", hash: "a45ae9ceefd835f445129186d305162ee40a2c7603b2c8bd762e4a51cbb303d7", bytes: 38764152,
    names: {"ja": "日本語", "ja-Hira": "日本語 (ひらがな)", "ja-Kana": "日本語 (カタカナ)"} },
  { id: "he", hash: "dcda824d137c690816796803af6dfccaab82beb3a1d9387e446803b12aa2d365", bytes: 37799563,
    names: {"he": "עברית"} },
  { id: "kk-ky", hash: "8cebf29c2f128fbbeed46a93681f47303dc80d0418a723671ba56fe2c2da1f06", bytes: 37766871,
    names: {"kk": "Қазақша", "ky": "Кыргызча"} },
  { id: "th-lo", hash: "eb8454822468b5d6b84846cd51ad92b1714278d435cefb818f8b43de68916e5c", bytes: 36804890,
    names: {"th": "ไทย", "lo": "ລາວ"} },
  { id: "my", hash: "d0deec7b8c745e5f66424c3b98e745d300b0c5f881372a040216dfcbdffda7ce", bytes: 35838550,
    names: {"my": "မြန်မာ"} },
  { id: "gu-bn-pa-si-or-as", hash: "5199fb8981ed019731d7baa1b078043607814b9c10ee76f0ef741a4583d9c83d", bytes: 38290793,
    names: {"gu": "ગુજરાતી", "pa": "ਪੰਜਾਬੀ", "si": "සිංහල", "or": "ଓଡ଼ିଆ", "as": "অসমীয়া"} },
  { id: "ta-te-kn-ml", hash: "650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853", bytes: 38749394,
    names: {"ta": "தமிழ்", "te": "తెలుగు", "kn": "ಕನ್ನಡ", "ml": "മലയാളം"} },
  { id: "hu-fi-et", hash: "1a9748a89206e1dd0d34111d36e9c26e6ce81118da9258287601adcaaebca353", bytes: 37774766,
    names: {"hu": "Magyar", "fi": "Suomi", "et": "Eesti"} },
  { id: "ro-sq", hash: "3ded1e7a2330cf38ebabbf1521d90f91ab6f3c32fbf01be009910fc190546d91", bytes: 36809390,
    names: {"ro": "Română", "sq": "Shqip"} },
  { id: "el", hash: "d3f8672c1908d2bcc34c92ee33b32ea89deea0c0e94559b923d5b4a7f3cc2361", bytes: 35845004,
    names: {"el": "Ελληνικά"} },
  { id: "ka-hy", hash: "28977ea8f4dae34968e1bc8f717dc8c34773fdbad97e5991c4fa369e22e5d73b", bytes: 36813389,
    names: {"ka": "ქართული", "hy": "Հայերեն"} },
  { id: "yue", hash: "8e7cce5aed5c546930259bb7f0eb5073b72194c2a403775b5b30e00c32fec29e", bytes: 39728127,
    names: {"yue": "廣東話"} },
  { id: "lt-lv", hash: "908d833e27a77289c20ff114b9567e45836d33eb7b79af037df649906b7d6991", bytes: 36807639,
    names: {"lt": "Lietuvių", "lv": "Latviešu"} },
  { id: "ku", hash: "9036cad19914bbdef6e57e75632c397bfea8a38fa2c247ac07098deb73e4b04a", bytes: 36787172,
    names: {"ku-Kurmanji": "Kurmancî", "ku-Sorani": "کوردیی سۆرانی"} },
  { id: "tt-ba", hash: "ef115fb5378a2dfed47504c39383fb64a57561fdc417044e1732a2959b7feb7c", bytes: 37754690,
    names: {"tt": "Татарча", "ba": "Башҡортса"} },
  { id: "mn", hash: "4ad0c074a4996f2e7de27a96504b5967fb53dc218b1c701c7c7b34d87f50f295", bytes: 36715471,
    names: {"mn": "Монгол"} },
  { id: "tg", hash: "33eaf337b15c98673606e8865be06aa5847c329aed16fd623ac80cdf46592785", bytes: 36742404,
    names: {"tg": "Тоҷикӣ"} },
  { id: "tk", hash: "17c8a03f92f6a80f3d20536fea81b685b8fe801f7b2226c767cf0f27fb27c967", bytes: 36778359,
    names: {"tk": "Türkmençe"} },
  { id: "am", hash: "51a75b6df8bdc1b1d220015c5a9849499dfe63b8e1c59b7e9d4fa5777f6bb827", bytes: 36730123,
    names: {"am": "አማርኛ"} },
  { id: "be", hash: "550c75a2e67f7d9a8f9a294a30d174ea3d4e6823035ce7905581f034c406f744", bytes: 36771925,
    names: {"be": "Беларуская"} },
  { id: "bn", hash: "acf676cdf33b97072f83224a5af7af105f1a4d86d7e448b6a4afc5d387cba791", bytes: 35834382,
    names: {"bn": "বাংলা"} },
];

const byLanguage = new Map(speechPacks.flatMap(pack => Object.keys(pack.names).map(tag => [tag, pack] as const)));
export const speechNames = Object.assign({}, ...speechPacks.map(pack => pack.names)) as Record<string, string>;
export const autoLanguages = ["ru", "en", "uk"];
const pairs = ["ru,en", "ru,uk", "en,uk"];
export const streamLanguages = ["auto", ...pairs, ...byLanguage.keys()] as [string, ...string[]];

export function speechPack(language: string) {
  if (language === "auto" || pairs.includes(language)) return speechPacks[0];
  const pack = byLanguage.get(language);
  if (!pack) throw new Error("Unsupported TinyASR language");
  return pack;
}
