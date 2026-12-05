import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore } from "./settings";
import { useDownloadStore } from "./download";

export interface LocalSong {
  name: string;
  artists: string;
  format: string;
  fileSize: string;
  filePath: string;
  hasCover: boolean;
  hasLyric: boolean;
  quality: string;
  source: string;
}

export interface DownloadingItem {
  id: number;
  name: string;
  artists: string;
  progress: number;
  speed?: string;
  status: "downloading" | "done" | "error";
  error?: string;
  attemptedQuality?: string;
}

export const useLocalStore = defineStore("local", () => {
  const songs = ref<LocalSong[]>([]);
  const selectedPaths = ref<Set<string>>(new Set());
  const searchQuery = ref("");
  const isLoading = ref(false);

  const downloadingItems = computed<DownloadingItem[]>(() =>
    useDownloadStore().downloadQueue
      .filter((task) => task.status !== "done")
      .map((task) => ({
        id: task.id,
        name: task.name,
        artists: task.artists,
        progress: task.progress,
        speed: task.speed,
        status: task.status === "waiting" ? "downloading" : task.status,
        error: task.error,
      }))
  );

  const downloadingCount = computed(() =>
    downloadingItems.value.filter((item) => item.status === "downloading").length
  );

  const searchedSongs = computed(() => {
    const query = searchQuery.value.trim().toLowerCase();
    if (!query) return songs.value;
    return songs.value.filter((song) =>
      song.name.toLowerCase().includes(query) || song.artists.toLowerCase().includes(query)
    );
  });
  const downloadedSongs = computed(() =>
    searchedSongs.value.filter((song) => song.source === "download")
  );
  const convertedSongs = computed(() =>
    searchedSongs.value.filter((song) => song.source === "converted")
  );

  const selectedCount = computed(() => selectedPaths.value.size);
  const allSelected = computed(() => {
    const visiblePaths = downloadedSongs.value.map((song) => song.filePath);
    return visiblePaths.length > 0 && visiblePaths.every((path) => selectedPaths.value.has(path));
  });

  function toggleSelect(path: string) {
    const newSet = new Set(selectedPaths.value);
    if (newSet.has(path)) {
      newSet.delete(path);
    } else {
      newSet.add(path);
    }
    selectedPaths.value = newSet;
  }

  function toggleSelectAll() {
    if (allSelected.value) {
      selectedPaths.value = new Set();
    } else {
      selectedPaths.value = new Set(downloadedSongs.value.map((song) => song.filePath));
    }
  }

  async function scanLocal() {
    isLoading.value = true;
    const settings = useSettingsStore();
    const dirs = [settings.settings.downloadPath];
    if (settings.settings.convertOutputPath && settings.settings.convertOutputPath !== settings.settings.downloadPath) {
      dirs.push(settings.settings.convertOutputPath);
    }
    try {
      const results = await invoke<LocalSong[]>("cmd_scan_local_dir", { dirs });
      songs.value = results;
    } catch (e) {
      console.error("Scan local failed:", e);
      songs.value = [];
    }
    isLoading.value = false;
  }

  async function deleteSelected() {
    const paths = Array.from(selectedPaths.value);
    try {
      await invoke("cmd_delete_files", { paths });
    } catch (e) {
      console.error("Delete failed:", e);
    }
    selectedPaths.value = new Set();
    await scanLocal();
  }

  async function openFolder() {
    const settings = useSettingsStore();
    try {
      await invoke("cmd_open_in_finder", { path: settings.settings.downloadPath });
    } catch (e) {
      console.error("Open folder failed:", e);
    }
  }

  return {
    songs, selectedPaths, searchQuery, isLoading,
    downloadingItems, downloadingCount,
    searchedSongs, downloadedSongs, convertedSongs, selectedCount, allSelected,
    toggleSelect, toggleSelectAll, scanLocal,
    deleteSelected, openFolder,
  };
});
