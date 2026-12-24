// Lightweight playable video resolver for src/portal.
export function extractYouTubeVideoId(url?: string): string {
  if (!url) return '';
  const clean = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/.*[?&]v=([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m?.[1]) return m[1];
  }
  return '';
}

export function extractDriveFileId(url?: string): string {
  if (!url) return '';
  const clean = url.trim();
  const m1 = clean.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
  if (m1?.[1]) return m1[1];
  const m2 = clean.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (m2?.[1]) return m2[1];
  return '';
}

export function getPlayableVideoInfo(url?: string): {
  kind: 'youtube' | 'drive_embed' | 'html5' | 'none';
  youtubeId?: string;
  src?: string;
  embedUrl?: string;
} {
  if (!url || !url.trim()) return { kind: 'none' };
  const trimmed = url.trim();
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) return { kind: 'youtube', youtubeId: ytId };

  const driveId = extractDriveFileId(trimmed);
  if (driveId) {
    return {
      kind: 'html5',
      src: `/api/proxy-media?url=${encodeURIComponent(`https://drive.google.com/uc?export=download&id=${driveId}`)}`,
      embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`,
    };
  }
  return { kind: 'html5', src: trimmed };
}
