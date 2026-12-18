import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSettingsStore } from "./settings";
import { useLocalStore } from "./local";
import { useConvertStore } from "./convert";

interface DownloadResult {
  success: boolean;
  filePath: string;
  hasCover: boolean;
  hasLyric: boolean;
  fileSize: number;
}

export interface SongInfo {
  id: number;
  name: string;
  artists: string;
  album: string;
  duration: number;
  size?: string;
  picUrl?: string;
  fee?: number;
}

export interface DownloadTask {
  id: number;
  name: string;
  artists: string;
  status: "waiting" | "downloading" | "done" | "error";
  progress: number;
  fileSize: string;
  speed?: string;
  hasCover: boolean;
  hasLyric: boolean;
  error?: string;
}

export interface DownloadProgressEvent {
  song_id: number;
  progress: number;
  speed: string;
}

export interface PlaylistTrack {
  id: number;
  name: string;
  artists: string;
  fee: number;
  album: string;
  pic_url: string;
}

export interface PlaylistResponse {
  id: number;
  name: string;
  cover_img_url: string;
  creator: string;
  track_count: number;
  description: string;
  tracks: PlaylistTrack[];
}

export interface AlbumSong {
  id: number;
  name: string;
  artists: string;
  fee: number;
  album: string;
  pic_url: string;
}

export interface AlbumResponse {
  id: number;
  name: string;
  cover_img_url: string;
  artist: string;
  songs: AlbumSong[];
}

export const useDownloadStore = defineStore("download", () => {
  const searchResults = ref<SongInfo[]>([]);
  const selectedIds = ref<Set<number>>(new Set());
  const downloadQueue = ref<DownloadTask[]>([]);
  const isSearching = ref(false);
  const searchQuality = ref("exhigh");

  // Listen for real-time download progress events from Rust backend
  listen<DownloadProgressEvent>("download-progress", (event) => {
    const { song_id, progress, speed } = event.payload;
    for (const task of downloadQueue.value) {
      if (task.id === song_id) {
        task.progress = progress;
        task.speed = speed;
        break;
      }
    }
  });

  const selectedCount = computed(() => selectedIds.value.size);
  const allSelected = computed(() =>
    searchResults.value.length > 0 && selectedIds.value.size === searchResults.value.length
  );

  function toggleSelect(id: number) {
    const newSet = new Set(selectedIds.value);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    selectedIds.value = newSet;
  }

  function toggleSelectAll() {
    if (allSelected.value) {
      selectedIds.value = new Set();
    } else {
      selectedIds.value = new Set(searchResults.value.map((s) => s.id));
    }
  }

  /** Song detail returned by cmd_get_song_detail */
  interface SongDetail {
    id: number;
    name: string;
    artists: string;
    album: string;
    pic_url?: string;
  }

  type LinkType = "song" | "playlist" | "album";
  type ParsedLink =
    | { type: LinkType; id: number }
    | { type: "short"; url: string };

  /**
   * Extract and parse a netease link from arbitrary text (bare URL or share text).
   * Supports song / playlist / album links and 163cn.tv short links.
   */
  function parseNeteaseLink(text: string): ParsedLink | null {
    const rawUrl = text.match(/https?:\/\/[^\s"'<>()（）]+/i)?.[0];
    if (!rawUrl) return null;

    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return null;
    }

    const host = url.hostname.toLowerCase();
    if (host === "163cn.tv") return { type: "short", url: rawUrl };
    if (!host.endsWith("music.163.com")) return null;

    const fullPath = url.pathname + url.hash;
    const typeMatch = fullPath.match(/\/(song|playlist|album)(?:[/?]|$)/);
    if (!typeMatch) return null;
    const type = typeMatch[1] as LinkType;

    // 1) Try query string (real ?id= or hash-fragment ?id=)
    const hashQs = url.hash.includes("?") ? url.hash.slice(url.hash.indexOf("?") + 1) : "";
    const params = new URLSearchParams(url.search.slice(1) || hashQs);
    const idFromQs = params.get("id");
    if (idFromQs && /^\d+$/.test(idFromQs)) return { type, id: Number(idFromQs) };

    // 2) Try path segments: /playlist/389345581 or #/playlist/389345581
    const idMatch = fullPath.match(/\/(?:song|playlist|album)\/(\d+)/);
    if (idMatch) return { type, id: Number(idMatch[1]) };

    return null;
  }

  async function search(keywords: string) {
    const trimmed = keywords.trim();
    if (!trimmed) return;
    isSearching.value = true;
    selectedIds.value = new Set();
    try {
      let parsed = parseNeteaseLink(trimmed);

      // Resolve 163cn.tv short links first
      if (parsed?.type === "short") {
        const resolvedUrl = await invoke<string>("cmd_resolve_redirect_url", {
          shortUrl: parsed.url,
        });
        const resolved = parseNeteaseLink(resolvedUrl);
        if (!resolved || resolved.type === "short") {
          searchResults.value = [];
          return;
        }
        parsed = resolved;
      }

      if (parsed) {
        if (parsed.type === "song") {
          const song = await invoke<SongDetail>("cmd_get_song_detail", {
            songId: parsed.id,
          });
          searchResults.value = [
            {
              id: song.id,
              name: song.name,
              artists: song.artists,
              album: song.album,
              duration: 0,
              picUrl: song.pic_url || "",
              fee: 0,
            },
          ];
        } else if (parsed.type === "playlist") {
          const playlist = await invoke<PlaylistResponse>("cmd_get_playlist_detail", {
            playlistId: parsed.id,
          });
          searchResults.value = playlist.tracks.map((r) => ({
            id: r.id,
            name: r.name,
            artists: r.artists,
            album: r.album,
            duration: 0,
            picUrl: r.pic_url || "",
            fee: r.fee || 0,
          }));
        } else {
          const album = await invoke<AlbumResponse>("cmd_get_album_detail", {
            albumId: parsed.id,
          });
          searchResults.value = album.songs.map((r) => ({
            id: r.id,
            name: r.name,
            artists: r.artists,
            album: r.album,
            duration: 0,
            picUrl: r.pic_url || "",
            fee: r.fee || 0,
          }));
        }
      } else {
        // Normal keyword search
        const results = await invoke<SongInfo[]>("cmd_search_music", {
          keywords: trimmed,
          limit: 30,
        });
        searchResults.value = results.map((r) => ({
          id: r.id,
          name: r.name,
          artists: r.artists,
          album: r.album,
          duration: 0,
          picUrl: r.picUrl || "",
          fee: r.fee || 0,
        }));
      }
    } catch (e) {
      console.error("Search failed:", e);
      searchResults.value = [];
    } finally {
      isSearching.value = false;
    }
  }

  async function startDownload() {
    const settings = useSettingsStore();
    const tasksToDownload = searchResults.value.filter((s) => selectedIds.value.has(s.id));
    selectedIds.value = new Set();

    // Add all tasks to queue as waiting
    for (const song of tasksToDownload) {
      downloadQueue.value.unshift({
        id: song.id,
        name: song.name,
        artists: song.artists,
        status: "waiting",
        progress: 0,
        fileSize: "",
        hasCover: false,
        hasLyric: false,
      });
    }

    // Concurrent pool: download up to maxConcurrentDownloads songs in parallel
    const concurrency = settings.settings.maxConcurrentDownloads;
    let running = 0;
    let index = 0;

    await new Promise<void>((resolve) => {
      function kickNext() {
        while (running < concurrency && index < tasksToDownload.length) {
          const song = tasksToDownload[index++];
          running++;
          downloadOne(song).finally(() => {
            running--;
            if (running === 0 && index >= tasksToDownload.length) {
              resolve();
            } else {
              kickNext();
            }
          });
        }
        if (tasksToDownload.length === 0) resolve();
      }
      kickNext();
    });
  }

  async function downloadOne(song: SongInfo) {
    const settings = useSettingsStore();

    // Mark as downloading
    const idx = downloadQueue.value.findIndex((t) => t.id === song.id);
    if (idx !== -1) {
      downloadQueue.value[idx] = { ...downloadQueue.value[idx], status: "downloading" };
    }

    try {
      const result = await invoke<DownloadResult>("cmd_download_song", {
        songId: song.id,
        quality: searchQuality.value,
        downloadDir: settings.settings.downloadPath,
        downloadCover: settings.settings.downloadCover,
        downloadLyric: settings.settings.downloadLyric,
        qualityFallback: settings.settings.qualityFallback,
      });

      await completeDownload(song.id, result);
    } catch (e) {
      const i = downloadQueue.value.findIndex((t) => t.id === song.id);
      if (i !== -1) {
        downloadQueue.value[i] = {
          ...downloadQueue.value[i],
          status: "error",
          error: String(e),
        };
      }
    }
  }

  async function completeDownload(songId: number, result: DownloadResult) {
    const settings = useSettingsStore();
    const local = useLocalStore();
    const task = downloadQueue.value.find((item) => item.id === songId);
    if (task) {
      Object.assign(task, {
        status: "done",
        progress: 100,
        fileSize: result.fileSize > 1024 * 1024
          ? `${(result.fileSize / (1024 * 1024)).toFixed(1)}MB`
          : `${Math.round(result.fileSize / 1024)}KB`,
        hasCover: result.hasCover,
        hasLyric: result.hasLyric,
      });
    }

    await local.scanLocal();
    setTimeout(() => {
      downloadQueue.value = downloadQueue.value.filter((item) => item.id !== songId);
    }, 2000);

    if (settings.settings.autoConvert && result.success) {
      void useConvertStore().startConvert([result.filePath], {
        format: settings.settings.convertFormat,
        outputPath: settings.settings.convertOutputPath,
        embedCover: true,
        embedLyric: true,
      });
    }
  }

  function removeDownloadTask(songId: number) {
    downloadQueue.value = downloadQueue.value.filter((task) => task.id !== songId);
  }

  async function retryDownload(songId: number, quality: string, name: string, artists: string) {
    const settings = useSettingsStore();
    removeDownloadTask(songId);

    downloadQueue.value.unshift({
      id: songId,
      name,
      artists,
      status: "downloading",
      progress: 0,
      fileSize: "",
      hasCover: false,
      hasLyric: false,
    });
    
    try {
      const result = await invoke<DownloadResult>("cmd_download_song", {
        songId,
        quality,
        downloadDir: settings.settings.downloadPath,
        downloadCover: settings.settings.downloadCover,
        downloadLyric: settings.settings.downloadLyric,
        qualityFallback: settings.settings.qualityFallback,
      });
      
      await completeDownload(songId, result);
    } catch (e) {
      const idx = downloadQueue.value.findIndex((t) => t.id === songId);
      if (idx !== -1) {
        downloadQueue.value[idx] = {
          ...downloadQueue.value[idx],
          status: "error",
          error: String(e),
        };
      }
    }
  }

  return {
    searchResults, selectedIds, downloadQueue, isSearching, searchQuality,
    selectedCount, allSelected,
    toggleSelect, toggleSelectAll, search, startDownload, retryDownload, removeDownloadTask,
  };
});
