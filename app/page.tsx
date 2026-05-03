'use client'

import { useState, useCallback, useEffect, useRef } from 'react'

type Weather = {
  city: string
  temp: number
  condition: string
  code: number
  lat: number
  lon: number
}

type GeoResult = {
  name: string
  country: string
  admin1?: string
}

const CITIES_BY_COUNTRY: Record<string, string[]> = {
  'Argentina':      ['Buenos Aires'],
  'Australia':      ['Sydney', 'Melbourne', 'Brisbane'],
  'Austria':        ['Vienna'],
  'Azerbaijan':     ['Baku'],
  'Belgium':        ['Brussels'],
  'Brazil':         ['Rio de Janeiro', 'São Paulo'],
  'Canada':         ['Toronto', 'Vancouver', 'Montreal'],
  'Chile':          ['Santiago'],
  'China':          ['Shanghai', 'Beijing'],
  'Colombia':       ['Bogotá', 'Cartagena'],
  'Croatia':        ['Dubrovnik'],
  'Cuba':           ['Havana'],
  'Czech Republic': ['Prague'],
  'Denmark':        ['Copenhagen'],
  'Egypt':          ['Cairo'],
  'Ethiopia':       ['Addis Ababa'],
  'Finland':        ['Helsinki'],
  'France':         ['Paris', 'Lyon'],
  'Georgia':        ['Tbilisi'],
  'Germany':        ['Berlin'],
  'Ghana':          ['Accra'],
  'Greece':         ['Athens'],
  'Hong Kong':      ['Hong Kong'],
  'Hungary':        ['Budapest'],
  'Iceland':        ['Reykjavik'],
  'India':          ['Mumbai', 'Delhi', 'Jaipur'],
  'Indonesia':      ['Jakarta', 'Bali'],
  'Ireland':        ['Dublin'],
  'Italy':          ['Rome', 'Milan', 'Venice'],
  'Japan':          ['Tokyo', 'Osaka', 'Kyoto'],
  'Kenya':          ['Nairobi'],
  'Malaysia':       ['Kuala Lumpur'],
  'Mexico':         ['Mexico City'],
  'Morocco':        ['Marrakech', 'Casablanca'],
  'Nepal':          ['Kathmandu'],
  'Netherlands':    ['Amsterdam'],
  'New Zealand':    ['Auckland', 'Wellington'],
  'Nigeria':        ['Lagos'],
  'Norway':         ['Oslo'],
  'Peru':           ['Lima'],
  'Philippines':    ['Manila'],
  'Poland':         ['Warsaw', 'Kraków'],
  'Portugal':       ['Lisbon', 'Porto'],
  'Senegal':        ['Dakar'],
  'Singapore':      ['Singapore'],
  'South Africa':   ['Cape Town'],
  'South Korea':    ['Seoul'],
  'Spain':          ['Barcelona', 'Madrid', 'Seville'],
  'Sweden':         ['Stockholm'],
  'Switzerland':    ['Zurich', 'Geneva'],
  'Taiwan':         ['Taipei'],
  'Tanzania':       ['Zanzibar'],
  'Thailand':       ['Bangkok'],
  'Turkey':         ['Istanbul'],
  'UAE':            ['Dubai', 'Abu Dhabi'],
  'United Kingdom': ['London', 'Edinburgh'],
  'United States':  ['New York', 'Los Angeles', 'Chicago', 'Miami', 'New Orleans', 'San Francisco'],
  'Vietnam':        ['Hanoi', 'Ho Chi Minh City'],
}

const ALL_CITIES = Object.values(CITIES_BY_COUNTRY).flat()

function getCondition(code: number): string {
  if (code <= 1)  return 'Clear'
  if (code <= 3)  return 'Cloudy'
  if (code <= 48) return 'Foggy'
  if (code <= 57) return 'Drizzle'
  if (code <= 67) return 'Rainy'
  if (code <= 77) return 'Snowy'
  if (code <= 82) return 'Showers'
  if (code <= 86) return 'Snow Showers'
  return 'Stormy'
}

function getAnimClass(code: number): string {
  if (code <= 1)  return 'anim-sunny'
  if (code <= 3)  return 'anim-cloudy'
  if (code <= 48) return 'anim-fog'
  if (code <= 77) return 'anim-snow'
  if (code <= 82) return 'anim-rain'
  if (code <= 86) return 'anim-snow'
  return 'anim-storm'
}

async function fetchCityImages(city: string): Promise<string[]> {
  try {
    const searchRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(city)}&srlimit=6&format=json&origin=*`
    ).then(r => r.json())

    const titles: string[] = (searchRes.query?.search ?? []).map((r: { title: string }) => r.title)
    if (!titles.length) return []

    const pagesRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${titles.map(t => encodeURIComponent(t)).join('|')}&prop=pageimages&pithumbsize=1200&format=json&origin=*`
    ).then(r => r.json())

    const urls = (Object.values(pagesRes.query?.pages ?? {}) as { thumbnail?: { source: string } }[])
      .map(p => p?.thumbnail?.source ?? '')
      .filter(url => url && !url.endsWith('.svg'))

    const unique = [...new Set(urls)]

    await Promise.all(unique.map(url =>
      new Promise<void>(resolve => {
        const img = new Image()
        img.onload = () => resolve()
        img.onerror = () => resolve()
        img.src = url
      })
    ))

    return unique
  } catch {
    return []
  }
}

export default function Home() {
  const [input, setInput]           = useState('')
  const [weather, setWeather]       = useState<Weather | null>(null)
  const [bgImages, setBgImages]     = useState<string[]>([])
  const [bgIndex, setBgIndex]       = useState(0)
  const [bgFading, setBgFading]     = useState(false)
  const [loading, setLoading]       = useState(false)
  const [error, setError]           = useState('')
  const [suggestions, setSuggestions]   = useState<GeoResult[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [showCountries, setShowCountries]     = useState(false)

  const debounceRef    = useRef<ReturnType<typeof setTimeout> | null>(null)
  const blurRef        = useRef<ReturnType<typeof setTimeout> | null>(null)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasLongPress   = useRef(false)

  // Carousel — restarts whenever bgImages changes
  useEffect(() => {
    if (bgImages.length <= 1) return
    setBgIndex(0)
    setBgFading(false)

    const interval = setInterval(() => {
      setBgFading(true)
      setTimeout(() => {
        setBgIndex(i => (i + 1) % bgImages.length)
        setBgFading(false)
      }, 600)
    }, 5000)

    return () => clearInterval(interval)
  }, [bgImages])

  const search = useCallback(async (city: string) => {
    setLoading(true)
    setError('')
    setSuggestions([])
    setShowSuggestions(false)
    try {
      const geo = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
      ).then(r => r.json())
      if (!geo.results?.length) {
        setError('City not found — try a different spelling.')
        return
      }
      const { latitude, longitude, name } = geo.results[0]
      const [wxData, images] = await Promise.all([
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&temperature_unit=fahrenheit`
        ).then(r => r.json()),
        fetchCityImages(name),
      ])
      setWeather({
        city: name,
        temp: Math.round(wxData.current.temperature_2m),
        condition: getCondition(wxData.current.weather_code),
        code: wxData.current.weather_code,
        lat: latitude,
        lon: longitude,
      })
      if (images.length) setBgImages(images)
    } catch {
      setError('Something went wrong — try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetch('https://ipapi.co/json/')
      .then(r => r.json())
      .then(data => search(data.city || 'Chicago'))
      .catch(() => search('Chicago'))
  }, [search])

  const fetchSuggestions = useCallback(async (query: string) => {
    if (query.length < 2) { setSuggestions([]); setShowSuggestions(false); return }
    try {
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`
      ).then(r => r.json())
      const results: GeoResult[] = res.results || []
      setSuggestions(results)
      setShowSuggestions(results.length > 0)
    } catch {
      setSuggestions([])
    }
  }, [])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setInput(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchSuggestions(val), 300)
  }

  const handleBlur = () => {
    blurRef.current = setTimeout(() => setShowSuggestions(false), 150)
  }

  const handleSuggestionClick = (name: string) => {
    if (blurRef.current) clearTimeout(blurRef.current)
    setInput(name)
    search(name)
  }

  const randomize = (countryFilter?: string) => {
    const pool = countryFilter ? CITIES_BY_COUNTRY[countryFilter] ?? ALL_CITIES : ALL_CITIES
    const city = pool[Math.floor(Math.random() * pool.length)]
    setInput(city)
    search(city)
  }

  const closeCountries = () => {
    setShowCountries(false)
    wasLongPress.current = false
  }

  const startLongPress = () => {
    wasLongPress.current = false
    longPressTimer.current = setTimeout(() => {
      wasLongPress.current = true
      setShowCountries(true)
    }, 500)
  }

  const cancelLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current)
  }

  const handleRandomizeClick = () => {
    if (!wasLongPress.current) randomize()
  }

  const mapSrc = weather
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${weather.lon - 0.12},${weather.lat - 0.12},${weather.lon + 0.12},${weather.lat + 0.12}&layer=mapnik&marker=${weather.lat},${weather.lon}`
    : null

  return (
    <main className="relative min-h-screen overflow-hidden flex flex-col items-center justify-end pb-20 bg-zinc-900">

      {/* Background carousel */}
      <div
        className="absolute inset-0 bg-cover bg-center transition-opacity duration-500"
        style={{
          backgroundImage: bgImages[bgIndex] ? `url(${bgImages[bgIndex]})` : undefined,
          opacity: bgFading ? 0 : 1,
        }}
      />

      {/* Gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

      {/* Condition animation layer */}
      {weather && <div className={`absolute inset-0 ${getAnimClass(weather.code)}`} />}

      {/* Map widget — bottom right */}
      {mapSrc && (
        <div className="hidden sm:block fixed bottom-6 right-6 w-40 h-40 rounded-2xl overflow-hidden border border-white/20 shadow-2xl z-20 bg-zinc-800">
          <iframe
            key={mapSrc}
            src={mapSrc}
            title="City map"
            className="w-full border-0"
            style={{ height: 'calc(100% + 100px)' }}
            loading="lazy"
          />
        </div>
      )}

      {/* Widget */}
      <div
        className="relative z-10 text-white text-center w-full max-w-md px-6"
        style={{ fontFamily: 'var(--font-playfair, serif)' }}
      >
        {weather && !loading && (
          <div className="fade-up mb-10">
            <p className="text-xs tracking-[0.45em] uppercase text-white/60 mb-2">
              {weather.city}
            </p>
            <p className="text-[9rem] leading-none font-bold">
              {weather.temp}<span className="text-[3rem] align-top ml-1">°</span>
            </p>
            <p className="text-lg tracking-[0.35em] uppercase text-white/75 mt-2">
              {weather.condition}
            </p>
          </div>
        )}

        <div className="relative">
          <form
            onSubmit={e => { e.preventDefault(); if (input.trim()) search(input.trim()) }}
            className="flex gap-2"
          >
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                value={input}
                onChange={handleInputChange}
                onBlur={handleBlur}
                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                placeholder="Enter a city…"
                className="w-full bg-white/10 backdrop-blur-sm border border-white/20 text-white placeholder-white/35 text-center px-5 py-3 rounded-full outline-none focus:border-white/50 transition-colors tracking-widest text-sm"
                style={{ fontFamily: 'inherit' }}
              />

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute bottom-full left-0 right-0 mb-2 bg-black/75 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden z-20">
                  {suggestions.map((s, i) => (
                    <button
                      key={i}
                      type="button"
                      onMouseDown={() => handleSuggestionClick(s.name)}
                      className="w-full text-left px-5 py-3 text-white text-sm hover:bg-white/10 transition-colors flex justify-between items-center border-b border-white/10 last:border-0"
                    >
                      <span className="tracking-wide">{s.name}</span>
                      <span className="text-white/45 text-xs ml-3 shrink-0">
                        {s.admin1 ? `${s.admin1}, ` : ''}{s.country}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleRandomizeClick}
                onMouseDown={startLongPress}
                onMouseUp={cancelLongPress}
                onMouseLeave={cancelLongPress}
                onTouchStart={startLongPress}
                onTouchEnd={cancelLongPress}
                onContextMenu={e => e.preventDefault()}
                disabled={loading}
                className="mt-3 w-full text-center text-white/45 hover:text-white/75 text-xs tracking-[0.3em] uppercase transition-colors disabled:opacity-30 cursor-pointer select-none"
              >
                Randomize
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="bg-white/15 hover:bg-white/25 border border-white/20 text-white px-6 py-3 rounded-full transition-colors text-sm tracking-widest disabled:opacity-40 cursor-pointer shrink-0 self-start"
            >
              {loading ? '…' : 'Go'}
            </button>
          </form>
        </div>

        {error && (
          <p className="mt-3 text-red-300/90 text-xs tracking-wider">{error}</p>
        )}
      </div>

      {showCountries && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={closeCountries}
        >
          <div
            className="bg-zinc-900/95 border border-white/15 rounded-3xl p-6 w-80 max-h-[70vh] overflow-y-auto"
            style={{ fontFamily: 'var(--font-playfair, serif)' }}
            onClick={e => e.stopPropagation()}
          >
            <p className="text-white/40 text-xs tracking-[0.35em] uppercase text-center mb-4">
              Pick a country
            </p>
            <div className="grid grid-cols-2 gap-1">
              {Object.keys(CITIES_BY_COUNTRY).map(country => (
                <button
                  key={country}
                  onClick={() => { randomize(country); closeCountries() }}
                  className="text-left px-3 py-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 text-xs tracking-wide transition-colors cursor-pointer"
                >
                  {country}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
