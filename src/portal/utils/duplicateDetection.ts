import { RegistrationSubmissionRecord, StudentRegistrant } from '../bridge/types';
import { normalizeDigits } from '../bridge/portalApi';

export type SimilarityMatchReason = 'phone' | 'email' | 'social' | 'name' | 'device' | 'location';

export const SIMILARITY_REASON_LABELS: Record<SimilarityMatchReason, string> = {
  phone: 'تطابق رقم الهاتف / واتساب',
  email: 'تطابق البريد الإلكتروني',
  social: 'تطابق معرف تيليغرام / لاين / تواصل',
  name: 'تشابه الاسم الكامل',
  device: 'تطابق نفس الجهاز (Device ID)',
  location: 'تطابق / قرب الموقع الجغرافي',
};

export interface SimilarityMatchItem {
  targetKind: 'submission' | 'registrant';
  targetId: string;
  targetName: string;
  targetDate?: string;
  reasons: SimilarityMatchReason[];
  reasonLabels: string[];
  matchedValue?: string;
  pairKey: string;
  clusterKeys: string[];
}

export interface DuplicateClusterMember {
  kind: 'registrant' | 'submission';
  id: string;
  name: string;
  status?: string;
  createdAt?: string;
  programLabel?: string;
  phone?: string;
  email?: string;
  social?: string;
  deviceId?: string;
  location?: string;
}

export interface DuplicateEntityCluster {
  key: string;
  matchType: SimilarityMatchReason;
  matchTypeLabel: string;
  normalizedValue: string;
  displayValue: string;
  dismissKey: string;
  members: DuplicateClusterMember[];
  isDismissed: boolean;
}

export function normalizePhoneForMatch(raw?: string): string {
  const digits = normalizeDigits(String(raw || '')).replace(/\D+/g, '');
  if (digits.length < 7) return '';
  // Normalize common Thailand prefixes: +66 / 66XXXXXXXXX -> 0XXXXXXXXX
  if (digits.startsWith('66') && digits.length >= 10 && digits.length <= 12) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('0066') && digits.length >= 12) {
    return '0' + digits.slice(4);
  }
  // If international 00 prefix (non-local), strip leading 00
  if (digits.startsWith('00') && digits.length > 10) {
    return digits.slice(2);
  }
  return digits;
}

export function normalizeEmailForMatch(raw?: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !clean.includes('@') || !clean.includes('.')) return '';
  return clean;
}

const IGNORED_SOCIAL_PLACEHOLDERS = new Set([
  'لا يوجد',
  'لايوجد',
  'ما عندي',
  'ليس لدي',
  'none',
  'no',
  'n/a',
  'na',
  'nil',
  'ไม่มี',
  '-',
  '—',
]);

export function normalizeSocialForMatch(raw?: string): string {
  let clean = String(raw || '').trim().toLowerCase();
  if (!clean || IGNORED_SOCIAL_PLACEHOLDERS.has(clean)) return '';
  clean = clean
    .replace(/^(line|fb|facebook|ig|instagram|tg|telegram|wa|whatsapp|x|twitter)\s*:\s*/i, '')
    .replace(
      /^https?:\/\/(www\.|m\.)?(t\.me|telegram\.me|line\.me\/ti\/p\/~?|line\.me|wa\.me|fb\.com|facebook\.com|instagram\.com|instagr\.am|x\.com|twitter\.com)\/?/i,
      ''
    )
    .replace(/^@+/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .trim();
  if (!clean || IGNORED_SOCIAL_PLACEHOLDERS.has(clean) || clean.length < 3) return '';
  if (/^\d+$/.test(clean) && clean.length >= 7) return ''; // avoid confusing pure phone numbers with handles
  return clean;
}

export function normalizeNameForMatch(raw?: string): string {
  const clean = String(raw || '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  // Require meaningful length so single short first names don't flood alerts
  const words = clean.split(' ').filter(Boolean);
  if (words.length >= 2 && clean.length >= 6) return clean;
  if (clean.length >= 10) return clean;
  return '';
}

export function normalizeDeviceIdForMatch(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean || clean.length < 6) return '';
  return clean.toUpperCase();
}

export function parseCoordsFromLocationStr(raw?: string): { lat: number; lng: number } | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/(-?\d{1,3}\.\d{3,})\s*[,،]\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function normalizeLocationTextForMatch(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s || s === 'غير متاح' || s === '-' || s === '—') return '';
  const stripped = s
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/-?\d{1,3}\.\d{3,}\s*[,،]\s*-?\d{1,3}\.\d{3,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (stripped.length < 4 || stripped === 'غير متاح') return '';
  return stripped;
}

export function computeHaversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function buildLocationMatchToken(raw?: string): { norm: string; display: string; coords: { lat: number; lng: number } | null } | null {
  const s = String(raw || '').trim();
  if (!s || s === 'غير متاح') return null;
  const coords = parseCoordsFromLocationStr(s);
  if (coords) {
    // Round to ~110m grid key for clustering; pairwise checks also enforce <= 150m Haversine
    const norm = `geo:${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`;
    return { norm, display: s, coords };
  }
  const txt = normalizeLocationTextForMatch(s);
  if (!txt) return null;
  // Require specific city/district format rather than country-only noise if possible
  if (!txt.includes(',') && !txt.includes('،') && txt.length < 8) return null;
  return { norm: `loc:${txt}`, display: s, coords: null };
}

export function makeSimilarityPairKey(idA: string, idB: string): string {
  const a = normalizeDigits(String(idA || '')).trim().toLowerCase();
  const b = normalizeDigits(String(idB || '')).trim().toLowerCase();
  if (!a || !b) return '';
  return `pair::${[a, b].sort().join('__')}`;
}

export function makeClusterDismissKey(
  matchType: SimilarityMatchReason,
  normalizedValue: string
): string {
  return `cluster::${matchType}::${normalizedValue}`;
}

export interface ExtractedContactTokens {
  phones: { norm: string; raw: string }[];
  emails: { norm: string; raw: string }[];
  socials: { norm: string; raw: string }[];
  nameNorm: string;
  devices: { norm: string; raw: string }[];
  locations: { norm: string; display: string; coords: { lat: number; lng: number } | null }[];
}

export function extractSubmissionContacts(sub: RegistrationSubmissionRecord): ExtractedContactTokens {
  const phonesMap = new Map<string, string>();
  const emailsMap = new Map<string, string>();
  const socialsMap = new Map<string, string>();

  const pushPhone = (raw?: string) => {
    const n = normalizePhoneForMatch(raw);
    if (n && !phonesMap.has(n)) phonesMap.set(n, String(raw || '').trim());
  };
  const pushEmail = (raw?: string) => {
    const n = normalizeEmailForMatch(raw);
    if (n && !emailsMap.has(n)) emailsMap.set(n, String(raw || '').trim());
  };
  const pushSocial = (raw?: string) => {
    const n = normalizeSocialForMatch(raw);
    if (n && !socialsMap.has(n)) socialsMap.set(n, String(raw || '').trim());
  };

  pushPhone(sub.phone);
  pushEmail(sub.email);
  String(sub.telegramUsername || '')
    .split('·')
    .forEach((part) => {
      const trimmed = part.trim();
      if (!trimmed || /^(تواصل بديل|طريقة بديلة|كيف نتواصل معك)\s*:/i.test(trimmed)) return;
      pushSocial(trimmed);
    });

  if (sub.answers && typeof sub.answers === 'object') {
    for (const [k, valRaw] of Object.entries(sub.answers)) {
      const val = String(valRaw || '').trim();
      if (!val || /^https?:\/\/drive\.google\.com/i.test(val)) continue;
      const kLower = k.toLowerCase();

      if (
        kLower.includes('هاتف') ||
        kLower.includes('جوال') ||
        kLower.includes('رقم') ||
        kLower.includes('واتس') ||
        kLower.includes('phone') ||
        kLower.includes('whatsapp') ||
        kLower.includes('tel')
      ) {
        pushPhone(val);
      }

      if (val.includes('@') && val.includes('.') && !val.includes(' ')) {
        pushEmail(val);
      } else if (
        kLower.includes('بريد') ||
        kLower.includes('إيميل') ||
        kLower.includes('ايميل') ||
        kLower.includes('email')
      ) {
        pushEmail(val);
      }

      if (
        kLower.includes('تيليغرام') ||
        kLower.includes('تليجرام') ||
        kLower.includes('لاين') ||
        kLower.includes('فيس') ||
        kLower.includes('انستغ') ||
        kLower.includes('انستق') ||
        kLower.includes('تويتر') ||
        kLower.includes('تواصل') ||
        kLower.includes('قنوات') ||
        kLower.includes('telegram') ||
        kLower.includes('line') ||
        kLower.includes('facebook') ||
        kLower.includes('instagram') ||
        kLower.includes('whatsapp') ||
        kLower === 'x' ||
        kLower.includes('social') ||
        kLower.includes('معرف')
      ) {
        pushSocial(val);
      }
    }
  }

  const devices: { norm: string; raw: string }[] = [];
  const devNorm = normalizeDeviceIdForMatch(sub.deviceId);
  if (devNorm) {
    devices.push({ norm: devNorm, raw: String(sub.deviceId || '').trim() });
  }
  const locations: { norm: string; display: string; coords: { lat: number; lng: number } | null }[] = [];
  const locTok = buildLocationMatchToken(sub.location);
  if (locTok) locations.push(locTok);

  return {
    phones: Array.from(phonesMap.entries()).map(([norm, raw]) => ({ norm, raw })),
    emails: Array.from(emailsMap.entries()).map(([norm, raw]) => ({ norm, raw })),
    socials: Array.from(socialsMap.entries()).map(([norm, raw]) => ({ norm, raw })),
    nameNorm: normalizeNameForMatch(sub.studentName),
    devices,
    locations,
  };
}

export function buildDuplicateClusters(
  submissions: RegistrationSubmissionRecord[],
  registrants: StudentRegistrant[],
  dismissedKeys: string[] = []
): DuplicateEntityCluster[] {
  const dismissedSet = new Set(dismissedKeys.map((k) => String(k || '').trim()).filter(Boolean));

  // Deduplicate person records across registrants + submissions keyed cleanly
  // Note: If a submission shares the exact same registrationId as an ID registrant,
  // merge their contact metadata so we don't falsely treat the same single person's
  // submission row and ID row as two "different" duplicate people!
  const entitiesByCanonicalId = new Map<
    string,
    {
      member: DuplicateClusterMember;
      tokens: ExtractedContactTokens;
    }
  >();

  for (const reg of registrants) {
    const cid = normalizeDigits(reg.id).trim();
    if (!cid) continue;
    const eNorm = normalizeEmailForMatch(reg.email);
    const emails = eNorm ? [{ norm: eNorm, raw: String(reg.email || '').trim() }] : [];
    const regDevices: { norm: string; raw: string }[] = [];
    const regLocations: { norm: string; display: string; coords: { lat: number; lng: number } | null }[] = [];
    const seenDevNorms = new Set<string>();
    const seenLocNorms = new Set<string>();
    (reg.devices || []).forEach((d) => {
      const dn = normalizeDeviceIdForMatch(d?.deviceId);
      if (dn && !seenDevNorms.has(dn)) {
        seenDevNorms.add(dn);
        regDevices.push({ norm: dn, raw: String(d.deviceId || '').trim() });
      }
      const lt = buildLocationMatchToken(d?.location);
      if (lt && !seenLocNorms.has(lt.norm)) {
        seenLocNorms.add(lt.norm);
        regLocations.push(lt);
      }
    });
    entitiesByCanonicalId.set(cid, {
      member: {
        kind: 'registrant',
        id: reg.id,
        name: reg.name,
        status: reg.status,
        programLabel: reg.programId,
        email: reg.email,
        deviceId: regDevices[0]?.raw,
        location: regLocations[0]?.display,
      },
      tokens: {
        phones: [],
        emails,
        socials: [],
        nameNorm: normalizeNameForMatch(reg.name),
        devices: regDevices,
        locations: regLocations,
      },
    });
  }

  submissions.forEach((sub, idx) => {
    const cid = normalizeDigits(sub.registrationId).trim() || `sub_row_${sub.rowIndex || idx}`;
    const subTokens = extractSubmissionContacts(sub);
    const existing = entitiesByCanonicalId.get(cid);
    if (existing) {
      // Enrich the registrant record with submission contact fields (phone/social/email/device/location/createdAt)
      const pMap = new Map(existing.tokens.phones.map((p) => [p.norm, p.raw]));
      subTokens.phones.forEach((p) => {
        if (!pMap.has(p.norm)) pMap.set(p.norm, p.raw);
      });
      const eMap = new Map(existing.tokens.emails.map((e) => [e.norm, e.raw]));
      subTokens.emails.forEach((e) => {
        if (!eMap.has(e.norm)) eMap.set(e.norm, e.raw);
      });
      const sMap = new Map(existing.tokens.socials.map((s) => [s.norm, s.raw]));
      subTokens.socials.forEach((s) => {
        if (!sMap.has(s.norm)) sMap.set(s.norm, s.raw);
      });
      const dMap = new Map(existing.tokens.devices.map((d) => [d.norm, d.raw]));
      subTokens.devices.forEach((d) => {
        if (!dMap.has(d.norm)) dMap.set(d.norm, d.raw);
      });
      const lMap = new Map(existing.tokens.locations.map((l) => [l.norm, l]));
      subTokens.locations.forEach((l) => {
        if (!lMap.has(l.norm)) lMap.set(l.norm, l);
      });
      existing.tokens = {
        phones: Array.from(pMap.entries()).map(([norm, raw]) => ({ norm, raw })),
        emails: Array.from(eMap.entries()).map(([norm, raw]) => ({ norm, raw })),
        socials: Array.from(sMap.entries()).map(([norm, raw]) => ({ norm, raw })),
        nameNorm: existing.tokens.nameNorm || subTokens.nameNorm,
        devices: Array.from(dMap.entries()).map(([norm, raw]) => ({ norm, raw })),
        locations: Array.from(lMap.values()),
      };
      if (!existing.member.phone && sub.phone) existing.member.phone = sub.phone;
      if (!existing.member.email && sub.email) existing.member.email = sub.email;
      if (!existing.member.social && sub.telegramUsername) existing.member.social = sub.telegramUsername;
      if (!existing.member.deviceId && sub.deviceId) existing.member.deviceId = sub.deviceId;
      if (!existing.member.location && sub.location) existing.member.location = sub.location;
      if (!existing.member.createdAt && sub.submittedAt) existing.member.createdAt = sub.submittedAt;
    } else {
      entitiesByCanonicalId.set(cid, {
        member: {
          kind: 'submission',
          id: sub.registrationId || cid,
          name: sub.studentName,
          status: sub.status || sub.stage,
          createdAt: sub.submittedAt,
          programLabel: sub.programName || sub.programId,
          phone: sub.phone || subTokens.phones[0]?.raw,
          email: sub.email || subTokens.emails[0]?.raw,
          social: sub.telegramUsername || subTokens.socials[0]?.raw,
          deviceId: sub.deviceId,
          location: sub.location,
        },
        tokens: subTokens,
      });
    }
  });

  const bucketMap = new Map<
    string,
    {
      matchType: SimilarityMatchReason;
      normVal: string;
      displayVal: string;
      members: Map<string, DuplicateClusterMember>;
    }
  >();

  const addToBucket = (
    matchType: SimilarityMatchReason,
    normVal: string,
    displayVal: string,
    entityKey: string,
    member: DuplicateClusterMember
  ) => {
    if (!normVal) return;
    const key = `${matchType}::${normVal}`;
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        matchType,
        normVal,
        displayVal: displayVal || normVal,
        members: new Map(),
      };
      bucketMap.set(key, bucket);
    }
    bucket.members.set(entityKey, member);
  };

  for (const [entityKey, entry] of entitiesByCanonicalId.entries()) {
    entry.tokens.phones.forEach((p) =>
      addToBucket('phone', p.norm, p.raw, entityKey, entry.member)
    );
    entry.tokens.emails.forEach((e) =>
      addToBucket('email', e.norm, e.raw, entityKey, entry.member)
    );
    entry.tokens.socials.forEach((s) =>
      addToBucket('social', s.norm, s.raw, entityKey, entry.member)
    );
    if (entry.tokens.nameNorm) {
      addToBucket('name', entry.tokens.nameNorm, entry.member.name, entityKey, entry.member);
    }
    entry.tokens.devices.forEach((d) =>
      addToBucket('device', d.norm, d.raw, entityKey, entry.member)
    );
    entry.tokens.locations.forEach((l) =>
      addToBucket('location', l.norm, l.display, entityKey, entry.member)
    );
  }

  const clusters: DuplicateEntityCluster[] = [];
  for (const [key, bucket] of bucketMap.entries()) {
    if (bucket.members.size < 2) continue;
    const membersArr = Array.from(bucket.members.values());
    const dismissKey = makeClusterDismissKey(bucket.matchType, bucket.normVal);
    // Check if either cluster key or all pairwise keys are dismissed
    let isDismissed = dismissedSet.has(dismissKey);
    if (!isDismissed && membersArr.length === 2) {
      const pk = makeSimilarityPairKey(membersArr[0].id, membersArr[1].id);
      if (pk && dismissedSet.has(pk)) isDismissed = true;
    }
    clusters.push({
      key,
      matchType: bucket.matchType,
      matchTypeLabel: SIMILARITY_REASON_LABELS[bucket.matchType],
      normalizedValue: bucket.normVal,
      displayValue: bucket.displayVal,
      dismissKey,
      members: membersArr,
      isDismissed,
    });
  }

  const priorityOrder: Record<SimilarityMatchReason, number> = {
    device: 1,
    phone: 2,
    email: 3,
    social: 4,
    location: 5,
    name: 6,
  };
  clusters.sort((a, b) => {
    if (a.isDismissed !== b.isDismissed) return a.isDismissed ? 1 : -1;
    if (priorityOrder[a.matchType] !== priorityOrder[b.matchType]) {
      return priorityOrder[a.matchType] - priorityOrder[b.matchType];
    }
    return b.members.length - a.members.length;
  });

  return clusters;
}

export function getSubmissionKeyForSimilarity(sub: RegistrationSubmissionRecord, idx = 0): string {
  return `${normalizeDigits(sub.registrationId) || 'row'}::${sub.rowIndex || idx}`;
}

export function findSubmissionSimilarityMap(
  submissions: RegistrationSubmissionRecord[],
  registrants: StudentRegistrant[],
  dismissedKeys: string[] = []
): Map<string, SimilarityMatchItem[]> {
  const dismissedSet = new Set(dismissedKeys.map((k) => String(k || '').trim()).filter(Boolean));
  const result = new Map<string, SimilarityMatchItem[]>();

  const subTokensList = submissions.map((s, idx) => ({
    sub: s,
    subKey: getSubmissionKeyForSimilarity(s, idx),
    normId: normalizeDigits(s.registrationId).trim(),
    tokens: extractSubmissionContacts(s),
  }));

  const regTokensList = registrants.map((r) => {
    const devTokens: { norm: string; raw: string }[] = [];
    const locTokens: { norm: string; display: string; coords: { lat: number; lng: number } | null }[] = [];
    (r.devices || []).forEach((d) => {
      const dn = normalizeDeviceIdForMatch(d?.deviceId);
      if (dn) devTokens.push({ norm: dn, raw: String(d.deviceId || '').trim() });
      const lt = buildLocationMatchToken(d?.location);
      if (lt) locTokens.push(lt);
    });
    return {
      reg: r,
      normId: normalizeDigits(r.id).trim(),
      emailNorm: normalizeEmailForMatch(r.email),
      nameNorm: normalizeNameForMatch(r.name),
      devices: devTokens,
      locations: locTokens,
    };
  });

  for (const item of subTokensList) {
    const matchesByTargetId = new Map<string, SimilarityMatchItem>();

    const recordMatch = (
      targetKind: 'submission' | 'registrant',
      targetId: string,
      targetName: string,
      targetDate: string | undefined,
      reason: SimilarityMatchReason,
      normVal: string,
      rawVal: string
    ) => {
      const targetNormId = normalizeDigits(targetId).trim();
      if (item.normId && targetNormId && item.normId === targetNormId) return;
      const pairKey = makeSimilarityPairKey(item.normId || item.subKey, targetNormId || targetId);
      const clusterKey = makeClusterDismissKey(reason, normVal);
      if ((pairKey && dismissedSet.has(pairKey)) || dismissedSet.has(clusterKey)) {
        return;
      }
      const key = `${targetKind}::${targetNormId || targetId}`;
      const existing = matchesByTargetId.get(key);
      if (existing) {
        if (!existing.reasons.includes(reason)) {
          existing.reasons.push(reason);
          existing.reasonLabels.push(SIMILARITY_REASON_LABELS[reason]);
        }
        if (!existing.clusterKeys.includes(clusterKey)) {
          existing.clusterKeys.push(clusterKey);
        }
      } else {
        matchesByTargetId.set(key, {
          targetKind,
          targetId,
          targetName,
          targetDate,
          reasons: [reason],
          reasonLabels: [SIMILARITY_REASON_LABELS[reason]],
          matchedValue: rawVal,
          pairKey,
          clusterKeys: [clusterKey],
        });
      }
    };

    for (const other of subTokensList) {
      if (other.subKey === item.subKey) continue;
      if (item.normId && other.normId && item.normId === other.normId) continue;

      for (const p of item.tokens.phones) {
        if (other.tokens.phones.some((op) => op.norm === p.norm)) {
          recordMatch(
            'submission',
            other.sub.registrationId || other.subKey,
            other.sub.studentName,
            other.sub.submittedAt,
            'phone',
            p.norm,
            p.raw
          );
        }
      }
      for (const e of item.tokens.emails) {
        if (other.tokens.emails.some((oe) => oe.norm === e.norm)) {
          recordMatch(
            'submission',
            other.sub.registrationId || other.subKey,
            other.sub.studentName,
            other.sub.submittedAt,
            'email',
            e.norm,
            e.raw
          );
        }
      }
      for (const s of item.tokens.socials) {
        if (other.tokens.socials.some((os) => os.norm === s.norm)) {
          recordMatch(
            'submission',
            other.sub.registrationId || other.subKey,
            other.sub.studentName,
            other.sub.submittedAt,
            'social',
            s.norm,
            s.raw
          );
        }
      }
      if (item.tokens.nameNorm && other.tokens.nameNorm === item.tokens.nameNorm) {
        recordMatch(
          'submission',
          other.sub.registrationId || other.subKey,
          other.sub.studentName,
          other.sub.submittedAt,
          'name',
          item.tokens.nameNorm,
          item.sub.studentName
        );
      }
      for (const d of item.tokens.devices) {
        if (other.tokens.devices.some((od) => od.norm === d.norm)) {
          recordMatch(
            'submission',
            other.sub.registrationId || other.subKey,
            other.sub.studentName,
            other.sub.submittedAt,
            'device',
            d.norm,
            d.raw
          );
        }
      }
      for (const l of item.tokens.locations) {
        const matchedLoc = other.tokens.locations.find(
          (ol) =>
            ol.norm === l.norm ||
            (l.coords && ol.coords && computeHaversineMeters(l.coords, ol.coords) <= 150)
        );
        if (matchedLoc) {
          recordMatch(
            'submission',
            other.sub.registrationId || other.subKey,
            other.sub.studentName,
            other.sub.submittedAt,
            'location',
            l.norm,
            l.display
          );
        }
      }
    }

    for (const rItem of regTokensList) {
      if (item.normId && rItem.normId && item.normId === rItem.normId) continue;
      const alreadyMatchedSub = rItem.normId
        ? matchesByTargetId.has(`submission::${rItem.normId}`)
        : false;
      if (alreadyMatchedSub) continue;

      if (rItem.emailNorm && item.tokens.emails.some((e) => e.norm === rItem.emailNorm)) {
        recordMatch(
          'registrant',
          rItem.reg.id,
          rItem.reg.name,
          undefined,
          'email',
          rItem.emailNorm,
          rItem.reg.email || rItem.emailNorm
        );
      }
      if (item.tokens.nameNorm && rItem.nameNorm && rItem.nameNorm === item.tokens.nameNorm) {
        recordMatch(
          'registrant',
          rItem.reg.id,
          rItem.reg.name,
          undefined,
          'name',
          item.tokens.nameNorm,
          rItem.reg.name
        );
      }
      for (const d of item.tokens.devices) {
        if (rItem.devices.some((rd) => rd.norm === d.norm)) {
          recordMatch(
            'registrant',
            rItem.reg.id,
            rItem.reg.name,
            undefined,
            'device',
            d.norm,
            d.raw
          );
        }
      }
      for (const l of item.tokens.locations) {
        const matchedLoc = rItem.locations.find(
          (rl) =>
            rl.norm === l.norm ||
            (l.coords && rl.coords && computeHaversineMeters(l.coords, rl.coords) <= 150)
        );
        if (matchedLoc) {
          recordMatch(
            'registrant',
            rItem.reg.id,
            rItem.reg.name,
            undefined,
            'location',
            l.norm,
            l.display
          );
        }
      }
    }

    const list = Array.from(matchesByTargetId.values());
    if (list.length > 0) {
      result.set(item.subKey, list);
    }
  }

  return result;
}
