/** YouTube の共有URLを埋め込み用URLに変換する。対応外のURLは null */
export const getYouTubeEmbedUrl = (url?: string): string | null => {
  const id = url?.match(/(?:youtu\.be\/|[?&]v=)([\w-]+)/)?.[1];
  return id ? `https://www.youtube.com/embed/${id}` : null;
};
