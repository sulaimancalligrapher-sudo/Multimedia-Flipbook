export function extractDriveFileId(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const matchPath = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchPath?.[1]) return matchPath[1];

  const matchQuery = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchQuery?.[1]) return matchQuery[1];

  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function isSafeUrlScheme(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:') || trimmed.startsWith('data:image/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getImageCandidates(rawUrl: string | undefined): string[] {
  if (!rawUrl) return [];
  const trimmed = rawUrl.trim();
  if (!trimmed) return [];

  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:')
  ) {
    return [trimmed];
  }

  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return [
      `/api/proxy-media?id=${encodeURIComponent(driveId)}&type=image`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w1600`,
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(driveId)}`,
    ];
  }

  if (isSafeUrlScheme(trimmed)) {
    return [trimmed];
  }
  return [];
}

export function resolveImageUrl(rawUrl: string | undefined): string {
  const candidates = getImageCandidates(rawUrl);
  return candidates[0] || '';
}

export function resolveAudioUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:audio/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return `/api/proxy-media?id=${encodeURIComponent(driveId)}&type=audio`;
  }

  return isSafeUrlScheme(trimmed) ? trimmed : '';
}

export function resolvePdfFetchUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:application/pdf') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return `/api/proxy-pdf?id=${encodeURIComponent(driveId)}`;
  }

  return `/api/proxy-pdf?url=${encodeURIComponent(trimmed)}`;
}

export interface ResolvedVideoSource {
  mode: 'iframe' | 'video';
  src: string;
  provider: 'youtube' | 'drive' | 'vimeo' | 'direct';
}

export function resolveVideoSource(rawUrl: string | undefined): ResolvedVideoSource | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // YouTube
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return {
      mode: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
      provider: 'youtube',
    };
  }

  // Vimeo
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return {
      mode: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
      provider: 'vimeo',
    };
  }

  // Google Drive preview
  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return {
      mode: 'iframe',
      src: `https://drive.google.com/file/d/${driveId}/preview`,
      provider: 'drive',
    };
  }

  if (!isSafeUrlScheme(trimmed)) return null;

  return {
    mode: 'video',
    src: trimmed,
    provider: 'direct',
  };
}
