import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useSettingsStore } from "./settings";
import { useLocalStore } from "./local";

export interface ConvertTask {
  id: string;
  name: string;
  artists: string;
  format: string;
  outputDir: string;
  embedCover: boolean;
  embedLyric: boolean;
  deleteSource: boolean;
  status: "waiting" | "converting" | "done" | "error";
  progress: number;
  error?: string;
}

export interface ConvertOptions {
  format?: string;
  outputPath?: string;
  embedCover?: boolean;
  embedLyric?: boolean;
}

export const useConvertStore = defineStore("convert", () => {
  const tasks = ref<ConvertTask[]>([]);
  const showModal = ref(false);
  const format = ref("m4a");
  const embedCover = ref(true);
  const embedLyric = ref(true);
  const outputPath = ref("");

  const queue = ref<string[]>([]);
  const isConverting = ref(false);
  let running = 0;
  let progressUnlisten: UnlistenFn | null = null;
  let listenerPromise: Promise<void> | null = null;

  const activeTasks = computed(() =>
    tasks.value.filter((task) => task.status !== "done")
  );
  async function ensureProgressListener() {
    if (progressUnlisten) return;
    if (!listenerPromise) {
      listenerPromise = listen<{
        fileKey: string;
        progress: number;
        status: string;
        error?: string;
      }>("convert-progress", (event) => {
        const task = tasks.value.find((item) => item.id === event.payload.fileKey);
        if (!task || task.status === "done" || task.status === "error") return;
        task.progress = event.payload.progress;
        task.status = event.payload.status as ConvertTask["status"];
        task.error = event.payload.error;
      }).then((unlisten) => {
        progressUnlisten = unlisten;
      }).catch((error) => {
        listenerPromise = null;
        throw error;
      });
    }
    await listenerPromise;
  }

  function updateTask(file: string, update: Partial<ConvertTask>) {
    const task = tasks.value.find((item) => item.id === file);
    if (task) Object.assign(task, update);
  }

  function runNext() {
    if (running > 0) return;

    const local = useLocalStore();
    const maxConcurrent = Math.max(1, Math.min(5, useSettingsStore().settings.maxConcurrentConverts));

    while (running < maxConcurrent && queue.value.length > 0) {
      const file = queue.value.shift()!;
      const task = tasks.value.find((item) => item.id === file);
      if (!task || task.status !== "waiting") continue;

      running++;
      isConverting.value = true;
      updateTask(file, { status: "converting", progress: 0 });

      void invoke<{
        output_path: string;
        success: boolean;
        error: string | null;
      }>("cmd_convert_audio", {
        params: {
          inputPath: file,
          outputFormat: task.format,
          embedCover: task.embedCover,
          embedLyric: task.embedLyric,
          outputDir: task.outputDir,
          deleteSource: task.deleteSource,
        },
      }).then((result) => {
        updateTask(file, {
          status: result.success ? "done" : "error",
          progress: result.success ? 100 : 0,
          error: result.error || undefined,
        });
      }).catch((error) => {
        updateTask(file, { status: "error", error: String(error) });
      }).finally(async () => {
        running--;
        if (running === 0 && queue.value.length === 0) {
          isConverting.value = false;
        }
        if (task?.status === "done") await local.scanLocal();
        if (running === 0 && queue.value.length > 0) runNext();
      });
    }

    if (running === 0 && queue.value.length === 0) isConverting.value = false;
  }

  async function startConvert(files: string[], options: ConvertOptions = {}) {
    await ensureProgressListener();

    const local = useLocalStore();
    const settings = useSettingsStore();
    const newFiles = files.filter((file) =>
      !tasks.value.some((task) => task.id === file && task.status !== "done" && task.status !== "error")
    );
    if (newFiles.length === 0) return;

    const config = {
      format: options.format || format.value,
      outputDir: options.outputPath || outputPath.value || settings.settings.convertOutputPath,
      embedCover: options.embedCover ?? embedCover.value,
      embedLyric: options.embedLyric ?? embedLyric.value,
      deleteSource: settings.settings.deleteSourceAfterConvert,
    };

    for (const file of newFiles) {
      const song = local.songs.find((item) => item.filePath === file);
      tasks.value.push({
        id: file,
        name: song?.name || file.split("/").pop() || file.split("\\").pop() || file,
        artists: song?.artists || "",
        ...config,
        status: "waiting",
        progress: 0,
      });
      queue.value.push(file);
    }

    runNext();
  }

  function openModal() {
    showModal.value = true;
  }

  function closeModal() {
    showModal.value = false;
  }

  return {
    tasks, activeTasks, showModal, format, embedCover, embedLyric, outputPath,
    startConvert, openModal, closeModal,
  };
});
