import { apiUrl } from './apiBase';

export interface PincodeAreaOption {
  name: string;
  branchType: string;
  deliveryStatus: string;
  district: string;
  block: string;
  division: string;
  state: string;
}

export interface PincodeLookupResult {
  ok: boolean;
  valid: boolean;
  pincode: string;
  state?: string;
  city?: string;
  district?: string;
  division?: string;
  region?: string;
  block?: string;
  areas?: PincodeAreaOption[];
  source?: string;
  error?: string;
}

const clientPincodeCache = new Map<string, PincodeLookupResult>();

export function normalizeGeoText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CITY_DISTRICT_ALIASES: Record<string, string[]> = {
  mumbai: ['mumbai suburban', 'greater mumbai', 'mumbai city', 'bombay'],
  'navi mumbai': ['thane', 'raigad', 'mumbai suburban'],
  delhi: [
    'new delhi',
    'central delhi',
    'south delhi',
    'north delhi',
    'east delhi',
    'west delhi',
    'south west delhi',
    'north west delhi',
    'south east delhi',
    'north east delhi',
    'shahdara',
  ],
  'new delhi': [
    'delhi',
    'central delhi',
    'south delhi',
    'south west delhi',
    'east delhi',
    'west delhi',
    'north delhi',
  ],
  bengaluru: ['bangalore', 'bengaluru urban', 'bangalore urban', 'bengaluru rural'],
  bangalore: ['bengaluru', 'bengaluru urban', 'bangalore urban', 'bengaluru rural'],
  gurugram: ['gurgaon'],
  gurgaon: ['gurugram'],
  noida: ['gautam buddha nagar', 'gautam budh nagar', 'greater noida'],
  'greater noida': ['gautam buddha nagar', 'gautam budh nagar', 'noida'],
  kolkata: ['calcutta', 'south 24 parganas', 'north 24 parganas', 'howrah'],
  chennai: ['madras', 'tiruvallur', 'chengalpattu', 'kancheepuram'],
  hyderabad: ['secunderabad', 'rangareddy', 'k v rangareddy', 'medchal malkajgiri', 'medchal'],
  secunderabad: ['hyderabad', 'medchal malkajgiri', 'rangareddy'],
  prayagraj: ['allahabad'],
  allahabad: ['prayagraj'],
  varanasi: ['banaras', 'benares'],
  vadodara: ['baroda'],
  kochi: ['cochin', 'ernakulam'],
  ernakulam: ['kochi', 'cochin'],
  pune: ['poona', 'pimpri chinchwad'],
  'pimpri chinchwad': ['pune'],
  ahmedabad: ['gandhinagar'],
  chandigarh: ['mohali', 'sas nagar', 'panchkula'],
  mohali: ['sas nagar', 'sahibzada ajit singh nagar', 'chandigarh'],
  'chhatrapati sambhajinagar': ['aurangabad'],
  aurangabad: ['chhatrapati sambhajinagar'],
  mangaluru: ['mangalore', 'dakshina kannada'],
  mysuru: ['mysore'],
  thiruvananthapuram: ['trivandrum'],
  kozhikode: ['calicut'],
  visakhapatnam: ['vizag'],
  vijayawada: ['krishna', 'ntr'],
  guwahati: ['kamrup', 'kamrup metropolitan'],
  patna: ['patna'],
  jaipur: ['jaipur'],
};

export async function lookupIndianPincode(rawPin: string): Promise<PincodeLookupResult> {
  const cleanPin = String(rawPin || '').replace(/\D/g, '').slice(0, 6);
  if (!/^[1-8][0-9]{5}$/.test(cleanPin)) {
    return {
      ok: false,
      valid: false,
      pincode: cleanPin,
      error: 'Please enter a valid 6-digit Indian PIN code (starts with 1–8).',
    };
  }

  const cached = clientPincodeCache.get(cleanPin);
  if (cached) return cached;

  try {
    const resp = await fetch(apiUrl(`/api/pincode/${cleanPin}`), {
      headers: { Accept: 'application/json' },
    });
    const data = (await resp.json()) as PincodeLookupResult;
    if (data && typeof data.valid === 'boolean') {
      if (resp.status !== 502 && resp.status !== 503) {
        clientPincodeCache.set(cleanPin, data);
      }
      return data;
    }
    return {
      ok: false,
      valid: false,
      pincode: cleanPin,
      error: 'Unexpected response while verifying PIN code.',
    };
  } catch {
    return {
      ok: false,
      valid: false,
      pincode: cleanPin,
      error: 'Unable to reach PIN verification service. Check your connection and retry.',
    };
  }
}

export function doesCityMatchPincode(
  enteredCity: string,
  pinData: PincodeLookupResult | null
): { matched: boolean; reason?: string } {
  const cleanEntered = normalizeGeoText(enteredCity);
  if (cleanEntered.length < 2) {
    return {
      matched: false,
      reason: 'Please enter your City name.',
    };
  }

  if (!pinData || !pinData.valid) {
    return {
      matched: false,
      reason: 'Please enter a valid 6-digit Indian PIN code first.',
    };
  }

  const rawCandidates: string[] = [
    pinData.city || '',
    pinData.district || '',
    pinData.division || '',
    pinData.block || '',
    pinData.region || '',
    ...(pinData.areas || []).flatMap((a) => [a.name, a.district, a.block, a.division]),
  ];

  // Union territories / city-states where State === City
  const stateNorm = normalizeGeoText(pinData.state || '');
  if (stateNorm === 'delhi' || stateNorm === 'chandigarh' || stateNorm === 'puducherry') {
    rawCandidates.push(stateNorm);
  }

  const normalizedCandidates = rawCandidates
    .map((c) => normalizeGeoText(c))
    .filter((c) => c.length >= 2);

  // Also include raw parenthetical tokens from post office names e.g. "Malviya Nagar (Jaipur)" -> "jaipur"
  for (const area of pinData.areas || []) {
    const parens = area.name.match(/\(([^)]+)\)/g);
    if (parens) {
      for (const p of parens) {
        const inner = normalizeGeoText(p);
        if (inner.length >= 2) normalizedCandidates.push(inner);
      }
    }
  }

  // Expand aliases for entered city
  const enteredVariants = new Set<string>([cleanEntered]);
  for (const alias of CITY_DISTRICT_ALIASES[cleanEntered] || []) {
    enteredVariants.add(normalizeGeoText(alias));
  }

  // Expand aliases for candidates
  const candidateVariants = new Set<string>(normalizedCandidates);
  for (const cand of normalizedCandidates) {
    for (const alias of CITY_DISTRICT_ALIASES[cand] || []) {
      candidateVariants.add(normalizeGeoText(alias));
    }
  }

  for (const ev of enteredVariants) {
    if (candidateVariants.has(ev)) {
      return { matched: true };
    }
    if (ev.length >= 3) {
      for (const cv of candidateVariants) {
        if (cv.includes(ev) || (cv.length >= 3 && ev.includes(cv))) {
          return { matched: true };
        }
      }
    }
  }

  const expectedLabel = [pinData.city || pinData.district, pinData.state].filter(Boolean).join(', ');
  return {
    matched: false,
    reason: `City "${enteredCity.trim()}" does not match PIN ${pinData.pincode} (${expectedLabel}). Please select or enter the matching city.`,
  };
}
