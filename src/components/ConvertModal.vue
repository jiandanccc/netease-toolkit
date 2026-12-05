<script setup lang="ts">
import { useConvertStore } from "../stores/convert";
import { useLocalStore } from "../stores/local";

const convert = useConvertStore();
const local = useLocalStore();

function confirmConvert() {
  const files = Array.from(local.selectedPaths);
  if (files.length === 0) return;
  local.selectedPaths = new Set();
  convert.closeModal();
  void convert.startConvert(files);
}

function handleCancel() {
  convert.closeModal();
}
</script>

<template>
  <Transition name="modal">
    <div
      v-if="convert.showModal"
      class="fixed inset-0 z-40 flex items-center justify-center"
      @click.self="handleCancel"
    >
      <!-- Fixed backdrop-blur layer to cover the full viewport -->
      <div class="fixed inset-0 bg-black/20 backdrop-blur-sm"></div>

      <div class="relative w-full max-w-md bg-apple-card rounded-2xl shadow-popover p-6 mx-4">
        <div class="flex items-center justify-between mb-5">
          <h2 class="text-base font-semibold text-apple-text">格式转换</h2>
          <button class="w-7 h-7 flex items-center justify-center rounded-full hover:bg-apple-divider transition-colors text-apple-secondary" @click="handleCancel">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <p class="text-sm text-apple-text mb-5">已选 {{ local.selectedCount }} 首歌曲</p>

        <div class="mb-5">
          <p class="text-xs text-apple-secondary font-medium mb-2">输出格式</p>
          <div class="flex gap-2">
            <button
              class="flex-1 py-2.5 rounded-xl text-sm font-medium transition-all border-2"
              :class="convert.format === 'mp3'
                ? 'border-apple-purple bg-apple-purple/5 text-apple-purple'
                : 'border-apple-divider text-apple-secondary hover:border-apple-gray'"
              @click="convert.format = 'mp3'"
            >MP3</button>
            <button
              class="flex-1 py-2.5 rounded-xl text-sm font-medium transition-all border-2"
              :class="convert.format === 'm4a'
                ? 'border-apple-purple bg-apple-purple/5 text-apple-purple'
                : 'border-apple-divider text-apple-secondary hover:border-apple-gray'"
              @click="convert.format = 'm4a'"
            >M4A</button>
          </div>
        </div>

        <div class="space-y-3 mb-5">
          <label class="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" v-model="convert.embedCover" class="sr-only peer" />
            <span class="w-5 h-5 rounded-md border-2 peer-checked:bg-apple-purple peer-checked:border-apple-purple flex items-center justify-center transition-all border-apple-gray">
              <svg v-if="convert.embedCover" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
            <span class="text-sm text-apple-text">嵌入封面</span>
          </label>
          <label class="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" v-model="convert.embedLyric" class="sr-only peer" />
            <span class="w-5 h-5 rounded-md border-2 peer-checked:bg-apple-purple peer-checked:border-apple-purple flex items-center justify-center transition-all border-apple-gray">
              <svg v-if="convert.embedLyric" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
            <span class="text-sm text-apple-text">嵌入歌词</span>
          </label>
        </div>

        <div class="mb-6">
          <p class="text-xs text-apple-secondary font-medium mb-2">输出目录</p>
          <div class="flex items-center gap-2">
            <code class="flex-1 text-xs text-apple-secondary bg-apple-bg px-3 py-2 rounded-lg truncate">{{ convert.outputPath }}</code>
            <button class="px-3 py-2 rounded-lg border border-apple-divider text-xs text-apple-secondary hover:bg-apple-bg transition-all">
              选择目录
            </button>
          </div>
        </div>

        <div class="flex gap-3">
          <button
            class="flex-1 py-2.5 rounded-xl border border-apple-divider text-apple-secondary text-sm font-medium hover:bg-apple-bg transition-all"
            @click="handleCancel"
          >
            取消
          </button>
          <button
            class="flex-1 py-2.5 rounded-xl bg-apple-purple text-white text-sm font-medium hover:brightness-110 transition-all"
            @click="confirmConvert"
          >
            开始转换
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.modal-enter-active { transition: all 0.2s ease-out; }
.modal-leave-active { transition: all 0.15s ease-in; }
.modal-enter-from { opacity: 0; }
.modal-leave-to { opacity: 0; }
.modal-enter-active > div:last-child { animation: modalIn 0.2s ease-out; }
.modal-leave-active > div:last-child { animation: modalIn 0.15s ease-in reverse; }
@keyframes modalIn {
  from { opacity: 0; transform: scale(0.95) translateY(8px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
</style>
