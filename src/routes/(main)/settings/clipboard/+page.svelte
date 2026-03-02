<script lang="ts">
  import { Button, CodeMirror, Label, List, Modal, Select, Setting } from '$lib/components';
  import { truncateClipboardText } from '$lib/clipboard';
  import { m } from '$lib/paraglide/messages';
  import { clipboardPinned, clipboardSize, pasteHideWhenNoRecent } from '$lib/stores.svelte';
  import type { ClipboardCodeLang, ClipboardPinnedItem, ClipboardPinnedType } from '$lib/types';
  import { javascript } from '@codemirror/lang-javascript';
  import { markdown } from '@codemirror/lang-markdown';
  import { python } from '@codemirror/lang-python';
  import { StreamLanguage } from '@codemirror/language';
  import { json } from '@codemirror/legacy-modes/mode/javascript';
  import { css } from '@codemirror/legacy-modes/mode/css';
  import { xml } from '@codemirror/legacy-modes/mode/xml';
  import { yaml } from '@codemirror/legacy-modes/mode/yaml';
  import {
    ClipboardTextIcon,
    CodeIcon,
    EyeIcon,
    EyeSlashIcon,
    KeyIcon,
    PencilSimpleLineIcon,
    SparkleIcon,
    TextTIcon
  } from 'phosphor-svelte';
  import { Icon } from '$lib/components';

  let pinnedModal: Modal;
  let editId: string | null = $state(null);
  let pinnedKeyword: string = $state('');
  let pinnedType: ClipboardPinnedType = $state('text');
  let pinnedText: string = $state('');
  let pinnedCodeLang: ClipboardCodeLang = $state('json');
  let visiblePasswordIds = $state<Set<string>>(new Set());

  const typeOptions: { value: ClipboardPinnedType; label: string; icon: typeof TextTIcon }[] = [
    { value: 'text', label: m.clipboard_type_text(), icon: TextTIcon },
    { value: 'password', label: m.clipboard_type_password(), icon: KeyIcon },
    { value: 'code', label: m.clipboard_type_code(), icon: CodeIcon }
  ];

  const codeLangOptions: { value: ClipboardCodeLang; label: string }[] = [
    { value: 'json', label: 'JSON' },
    { value: 'javascript', label: 'JavaScript' },
    { value: 'python', label: 'Python' },
    { value: 'html', label: 'HTML' },
    { value: 'css', label: 'CSS' },
    { value: 'markdown', label: 'Markdown' },
    { value: 'yaml', label: 'YAML' }
  ];

  function getCodeLanguage(lang: ClipboardCodeLang) {
    switch (lang) {
      case 'json':
        return StreamLanguage.define(json);
      case 'javascript':
        return javascript();
      case 'python':
        return python();
      case 'html':
        return StreamLanguage.define(xml);
      case 'css':
        return StreamLanguage.define(css);
      case 'markdown':
        return markdown();
      case 'yaml':
        return StreamLanguage.define(yaml);
      default:
        return StreamLanguage.define(json);
    }
  }

  function togglePasswordVisibility(id: string) {
    visiblePasswordIds = new Set(visiblePasswordIds);
    if (visiblePasswordIds.has(id)) {
      visiblePasswordIds.delete(id);
    } else {
      visiblePasswordIds.add(id);
    }
  }

  function openPinnedModal(item?: ClipboardPinnedItem) {
    if (item) {
      editId = item.id;
      pinnedKeyword = item.keyword ?? truncateClipboardText(item.text);
      pinnedType = item.type ?? 'text';
      pinnedText = item.text;
      pinnedCodeLang = (item.language as ClipboardCodeLang) ?? 'json';
    } else {
      editId = null;
      pinnedKeyword = '';
      pinnedType = 'text';
      pinnedText = '';
      pinnedCodeLang = 'json';
    }
    pinnedModal.show();
  }

  function savePinnedItem() {
    const keyword = pinnedKeyword.trim();
    const text = pinnedText.trim();
    if (!keyword || !text) return;

    if (editId) {
      const arr = clipboardPinned.current;
      const idx = arr.findIndex((p) => p.id === editId);
      if (idx !== -1) {
        arr[idx] = {
          ...arr[idx],
          keyword,
          type: pinnedType,
          text,
          language: pinnedType === 'code' ? pinnedCodeLang : undefined
        };
        clipboardPinned.current = [...arr];
      }
    } else {
      clipboardPinned.current = [
        ...clipboardPinned.current,
        {
          id: crypto.randomUUID(),
          keyword,
          type: pinnedType,
          text,
          language: pinnedType === 'code' ? pinnedCodeLang : undefined
        }
      ];
    }
    pinnedModal.close();
  }
</script>

<div class="flex flex-col gap-2">
  <Setting icon={ClipboardTextIcon} title={m.clipboard_settings()} class="min-h-(--app-h)">
    <fieldset class="fieldset">
      <label class="label cursor-pointer gap-2">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          bind:checked={pasteHideWhenNoRecent.current}
        />
        <span class="text-sm" title={m.paste_hide_when_no_recent_tip()}>{m.paste_hide_when_no_recent()}</span>
      </label>
      <div class="divider my-0 opacity-60"></div>
      <Label>{m.clipboard_history_size()}</Label>
      <select
        class="select select-sm w-36"
        bind:value={clipboardSize.current}
      >
        <option value={3}>{m.history_recent_3()}</option>
        <option value={5}>{m.history_recent_5()}</option>
        <option value={7}>{m.history_recent_7()}</option>
        <option value={10}>{m.history_recent_10()}</option>
      </select>
    </fieldset>
    <div class="divider my-0 opacity-60"></div>
    <List
      icon={SparkleIcon}
      title={m.clipboard_pinned_items()}
      name={m.clipboard_pinned_items()}
      hint={m.clipboard_pinned_add()}
      bind:data={clipboardPinned.current}
      oncreate={() => openPinnedModal()}
    >
      {#snippet row(item)}
        <ClipboardTextIcon class="size-5 shrink-0" />
        <div class="list-col-grow flex min-w-0 items-center gap-1">
          {#if item.type === 'password'}
            <span class="truncate" title={visiblePasswordIds.has(item.id) ? item.text : undefined}>
              {visiblePasswordIds.has(item.id) ? truncateClipboardText(item.text) : '••••••••'}
            </span>
            <Button
              icon={visiblePasswordIds.has(item.id) ? EyeSlashIcon : EyeIcon}
              class="btn-ghost btn-xs shrink-0"
              onclick={(e) => {
                e.stopPropagation();
                togglePasswordVisibility(item.id);
              }}
              title={visiblePasswordIds.has(item.id) ? m.clipboard_hide() : m.clipboard_show()}
            />
          {:else}
            <span class="truncate" title={item.text}>
              {truncateClipboardText(item.keyword || item.text)}
            </span>
          {/if}
        </div>
        <Button
          icon={PencilSimpleLineIcon}
          onclick={(event) => {
            event.stopPropagation();
            openPinnedModal(item);
          }}
        />
      {/snippet}
    </List>
  </Setting>
</div>

<Modal
  bind:this={pinnedModal}
  icon={ClipboardTextIcon}
  title={editId ? m.update() : m.clipboard_pinned_add()}
  onclose={() => {
    editId = null;
    pinnedKeyword = '';
    pinnedType = 'text';
    pinnedText = '';
    pinnedCodeLang = 'json';
  }}
>
  <form
    method="dialog"
    onsubmit={(e) => {
      e.preventDefault();
      savePinnedItem();
    }}
  >
    <fieldset class="fieldset flex flex-col gap-3">
      <div>
        <Label>{m.clipboard_keyword()}</Label>
        <input
          type="text"
          class="input input-bordered w-full"
          placeholder={m.clipboard_keyword_placeholder()}
          bind:value={pinnedKeyword}
        />
      </div>
      <div>
        <Label>{m.clipboard_type()}</Label>
        <div class="join flex w-full">
          {#each typeOptions as opt (opt.value)}
            {@const TypeIcon = opt.icon}
            <button
              type="button"
              class="btn join-item btn-sm flex flex-1 items-center justify-center gap-1.5"
              class:btn-active={pinnedType === opt.value}
              onclick={() => (pinnedType = opt.value)}
            >
              <Icon icon={TypeIcon} class="size-4" />
              <span class="truncate">{opt.label}</span>
            </button>
          {/each}
        </div>
      </div>
      {#if pinnedType === 'code'}
        <div>
          <Label>{m.clipboard_code_lang()}</Label>
          <Select
            bind:value={pinnedCodeLang}
            options={codeLangOptions}
            class="select-sm w-full"
          />
        </div>
      {/if}
      <div>
        <Label>{m.clipboard_content()}</Label>
        {#if pinnedType === 'code'}
          {#key pinnedCodeLang}
            <CodeMirror
              language={getCodeLanguage(pinnedCodeLang)}
              bind:document={pinnedText}
              minHeight="10rem"
              maxHeight="16rem"
              enlarger={false}
            />
          {/key}
        {:else}
          <textarea
            class="textarea textarea-bordered w-full min-h-24"
            placeholder={m.clipboard_text_placeholder()}
            bind:value={pinnedText}
          ></textarea>
        {/if}
      </div>
    </fieldset>
    <div class="modal-action">
      <button type="button" class="btn" onclick={() => pinnedModal.close()}>
        {m.cancel()}
      </button>
      <button type="submit" class="btn btn-submit" disabled={!pinnedKeyword.trim() || !pinnedText.trim()}>
        {m.confirm()}
      </button>
    </div>
  </form>
</Modal>
