// Standalone YouTube URL parser for CorrectionVideoPlayer.
export function extractYouTubeVideoId(url?: string): string | null {
  const clean = String(url || '').trim();
  if (!clean) return null;
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/i,
    /[?&]v=([A-Za-z0-9_-]{11})/i,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}
