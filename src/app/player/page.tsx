import VideoPlayer from "@/components/VideoPlayer";

export default function PlayerPage() {
  // Public HLS test stream (works in Chrome)
  const fallbackUrl = "https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8";

  // For demo purposes, use the fallback
  const playableUrl = fallbackUrl;

  return (
    <div className="flex flex-col items-center justify-center p-8 min-h-screen">
      <h1 className="text-2xl font-bold mb-6">Video Player Demo</h1>
      <div className="w-full max-w-3xl">
        <VideoPlayer src={playableUrl} />
      </div>
    </div>
  );
}
