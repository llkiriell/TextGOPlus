<script lang="ts">
  import { Button, Icon, Label, Select, Setting } from '$lib/components';
  import { m } from '$lib/paraglide/messages';
  import {
    DEFAULT_TOOLBAR_COLORS,
    toolbarAppearance,
    toolbarCustomColors,
    toolbarPopupTheme
  } from '$lib/stores.svelte';
  import {
    ArrowCounterClockwiseIcon,
    CheckIcon,
    CopySimpleIcon,
    DotsThreeVerticalIcon,
    LineVerticalIcon,
    PaletteIcon,
    ScissorsIcon,
    SelectionBackgroundIcon
  } from 'phosphor-svelte';
  import { fly } from 'svelte/transition';
  import { onMount } from 'svelte';

  // draft colors for real-time preview (user edits here, Apply persists). Deep copy so borderColor and all keys are always present.
  let draftColors = $state<typeof DEFAULT_TOOLBAR_COLORS>({
    light: { ...DEFAULT_TOOLBAR_COLORS.light },
    dark: { ...DEFAULT_TOOLBAR_COLORS.dark }
  });

  onMount(() => {
    const stored = toolbarCustomColors.current;
    draftColors = {
      light: { ...DEFAULT_TOOLBAR_COLORS.light, ...stored.light, borderColor: stored.light?.borderColor ?? '' },
      dark: { ...DEFAULT_TOOLBAR_COLORS.dark, ...stored.dark, borderColor: stored.dark?.borderColor ?? '' }
    };
  });

  function applyColors() {
    const light: typeof DEFAULT_TOOLBAR_COLORS.light = {
      bg: draftColors.light.bg ?? '',
      text: draftColors.light.text ?? '',
      hoverBg: draftColors.light.hoverBg ?? '',
      hoverText: draftColors.light.hoverText ?? '',
      borderColor: draftColors.light.borderColor ?? ''
    };
    const dark: typeof DEFAULT_TOOLBAR_COLORS.dark = {
      bg: draftColors.dark.bg ?? '',
      text: draftColors.dark.text ?? '',
      hoverBg: draftColors.dark.hoverBg ?? '',
      hoverText: draftColors.dark.hoverText ?? '',
      borderColor: draftColors.dark.borderColor ?? ''
    };
    toolbarCustomColors.current = { light, dark };
  }

  function resetColors() {
    draftColors = {
      light: { ...DEFAULT_TOOLBAR_COLORS.light },
      dark: { ...DEFAULT_TOOLBAR_COLORS.dark }
    };
    toolbarCustomColors.current = { ...draftColors };
  }

  // preview theme for the toolbar preview (independent from actual theme)
  let previewTheme = $state<'light' | 'dark'>('light');

  // hex por defecto (equivalentes al tema en app.css); deben ir antes de los $derived que los usan
  const DEFAULT_HEX = {
    light: { bg: '#e5e7eb', text: '#1f2937', hoverBg: '#d1d5db', hoverText: '#6366f1' },
    dark: {
      bg: '#3d3d48',
      text: '#f9f9f7',
      hoverBg: '#393942',
      hoverText: '#e8799a'
    }
  };

  // colors to use in preview (draft = real-time); hover usa siempre default si no hay custom para que coincida con el widget
  const previewColors = $derived(draftColors[previewTheme]);
  const previewHoverBg = $derived(previewColors.hoverBg || DEFAULT_HEX[previewTheme].hoverBg);
  const previewHoverText = $derived(previewColors.hoverText || DEFAULT_HEX[previewTheme].hoverText);
  const fontWeight = $derived(toolbarAppearance.current.fontWeight ?? 400);
  const toolbarBarStyle = $derived(
    [
      previewColors.bg ? `background: ${previewColors.bg}${toolbarAppearance.current.opaque ? 'ff' : 'f2'}` : '',
      previewColors.text ? `color: ${previewColors.text}` : '',
      `font-weight: ${fontWeight}`
    ]
      .filter(Boolean)
      .join('; ') || undefined
  );
  const previewBarBgClass = $derived(toolbarAppearance.current.opaque ? 'bg-base-200' : 'bg-base-200/95');

  // mock actions for preview - showing all possible display modes (icon, label, both, overflow)
  const previewActions = [
    { id: '1', icon: CopySimpleIcon, label: 'Copy', displayMode: 'icon' as const },
    { id: '2', icon: ScissorsIcon, label: 'Cut', displayMode: 'label' as const },
    { id: '3', icon: SelectionBackgroundIcon, label: 'Paste', displayMode: 'both' as const },
    { id: '4', icon: CopySimpleIcon, label: 'camelCase', displayMode: 'both' as const },
    { id: '5', icon: CopySimpleIcon, label: 'Texto...', displayMode: 'both' as const },
    { id: '6', icon: ScissorsIcon, label: 'Más', displayMode: 'both' as const },
    { id: '7', icon: CopySimpleIcon, label: 'Extra', displayMode: 'both' as const }
  ];
  const visiblePreviewActions = $derived(previewActions.slice(0, 6));
  const hasOverflow = $derived(previewActions.length > 6);

  function updateColor(
    mode: 'light' | 'dark',
    key: 'bg' | 'text' | 'hoverBg' | 'hoverText' | 'borderColor',
    value: string
  ) {
    const str = value.trim().replace(/^#/, '');
    let hex = '';
    if (str) {
      if (/^[0-9a-fA-F]{3}$/.test(str)) hex = '#' + str.replace(/(.)/g, '$1$1');
      else if (/^[0-9a-fA-F]{6}$/.test(str)) hex = '#' + str;
    }
    draftColors = {
      ...draftColors,
      [mode]: { ...draftColors[mode], [key]: hex }
    };
  }

  const previewBorderColor = $derived(String(previewColors.borderColor ?? '').trim());
  const previewWrapperClass = $derived(
    `toolbar-preview-custom w-fit overflow-hidden rounded-box ${toolbarAppearance.current.shadow ? 'shadow-sm' : ''} ${!previewBorderColor ? 'border border-base-content/10' : ''}`
  );
  const previewWrapperStyle = $derived(
    previewBorderColor
      ? `border: 1px solid ${previewBorderColor}; --toolbar-hover-bg: ${previewHoverBg}; --toolbar-hover-text: ${previewHoverText}`
      : `--toolbar-hover-bg: ${previewHoverBg}; --toolbar-hover-text: ${previewHoverText}`
  );
  const previewBarBlurClass = $derived(
    toolbarAppearance.current.blur ? 'backdrop-blur-xl' : 'backdrop-blur-sm'
  );
</script>

<div id="appearance-page" class="flex flex-col gap-2">
  <div id="appearance-theme-section">
    <Setting icon={CopySimpleIcon} title={m.toolbar_popup_theme()} tip={m.toolbar_popup_theme_tip()}>
    <fieldset class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-1">
        <Label>{m.theme_settings()}</Label>
        <Select
          options={[
            { value: 'light', label: m.light_theme() },
            { value: 'dark', label: m.dark_theme() },
            { value: 'system', label: m.system_theme() }
          ]}
          bind:value={toolbarPopupTheme.current}
          class="w-36 select-sm"
        />
      </div>
      <label class="label cursor-pointer gap-2">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          checked={toolbarAppearance.current.shadow}
          onchange={(e) => (toolbarAppearance.current = { ...toolbarAppearance.current, shadow: e.currentTarget.checked })}
        />
        <span class="text-sm">{m.toolbar_shadow()}</span>
      </label>
      <label class="label cursor-pointer gap-2">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          checked={toolbarAppearance.current.blur}
          onchange={(e) => (toolbarAppearance.current = { ...toolbarAppearance.current, blur: e.currentTarget.checked })}
        />
        <span class="text-sm">{m.toolbar_blur()}</span>
      </label>
      <label class="label cursor-pointer gap-2">
        <input
          type="checkbox"
          class="checkbox checkbox-sm"
          checked={toolbarAppearance.current.opaque}
          onchange={(e) => (toolbarAppearance.current = { ...toolbarAppearance.current, opaque: e.currentTarget.checked })}
        />
        <span class="text-sm">{m.toolbar_opaque()}</span>
      </label>
      <fieldset class="flex flex-col gap-2 pt-2">
        <div class="flex items-center justify-between gap-1">
          <Label tip={m.toolbar_font_weight_tip()}>{m.toolbar_font_weight()}</Label>
          <span class="text-sm opacity-70">{toolbarAppearance.current.fontWeight ?? 400}</span>
        </div>
        <input
          class="range w-full text-emphasis range-xs"
          type="range"
          min="400"
          max="700"
          step="100"
          value={toolbarAppearance.current.fontWeight ?? 400}
          oninput={(e) =>
            (toolbarAppearance.current = {
              ...toolbarAppearance.current,
              fontWeight: parseInt(e.currentTarget.value, 10)
            })}
        />
        <div class="flex justify-between text-xs opacity-70">
          <span>400</span>
          <span>500</span>
          <span>600</span>
          <span>700</span>
        </div>
      </fieldset>
    </fieldset>
    </Setting>
  </div>

  <div id="appearance-toolbar-colors-section">
    <Setting icon={PaletteIcon} title={m.toolbar_colors()} tip={m.toolbar_colors_tip()}>
      <div class="flex flex-col gap-4">
        <!-- Light mode colors -->
        <fieldset class="flex flex-col gap-2">
          <legend class="text-sm font-medium opacity-80">{m.light_theme()}</legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_bg()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.light.bg || '#e5e7eb'}
                  oninput={(e) => updateColor('light', 'bg', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.light.bg || DEFAULT_HEX.light.bg}
                  oninput={(e) => updateColor('light', 'bg', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_text()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.light.text || '#1f2937'}
                  oninput={(e) => updateColor('light', 'text', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.light.text || DEFAULT_HEX.light.text}
                  oninput={(e) => updateColor('light', 'text', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_hover_bg()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.light.hoverBg || '#d1d5db'}
                  oninput={(e) => updateColor('light', 'hoverBg', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.light.hoverBg || DEFAULT_HEX.light.hoverBg}
                  oninput={(e) => updateColor('light', 'hoverBg', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_hover_text()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.light.hoverText || '#6366f1'}
                  oninput={(e) => updateColor('light', 'hoverText', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.light.hoverText || DEFAULT_HEX.light.hoverText}
                  oninput={(e) => updateColor('light', 'hoverText', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_border_color()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.light.borderColor || '#000000'}
                  oninput={(e) => updateColor('light', 'borderColor', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.light.borderColor}
                  oninput={(e) => updateColor('light', 'borderColor', e.currentTarget.value)}
                  placeholder="#"
                />
              </div>
            </label>
          </div>
        </fieldset>
        <!-- Dark mode colors -->
        <fieldset class="flex flex-col gap-2">
          <legend class="text-sm font-medium opacity-80">{m.dark_theme()}</legend>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_bg()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.dark.bg || DEFAULT_HEX.dark.bg}
                  oninput={(e) => updateColor('dark', 'bg', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.dark.bg || DEFAULT_HEX.dark.bg}
                  oninput={(e) => updateColor('dark', 'bg', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_text()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.dark.text || DEFAULT_HEX.dark.text}
                  oninput={(e) => updateColor('dark', 'text', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.dark.text || DEFAULT_HEX.dark.text}
                  oninput={(e) => updateColor('dark', 'text', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_hover_bg()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.dark.hoverBg || DEFAULT_HEX.dark.hoverBg}
                  oninput={(e) => updateColor('dark', 'hoverBg', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.dark.hoverBg || DEFAULT_HEX.dark.hoverBg}
                  oninput={(e) => updateColor('dark', 'hoverBg', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_color_hover_text()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.dark.hoverText || DEFAULT_HEX.dark.hoverText}
                  oninput={(e) => updateColor('dark', 'hoverText', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.dark.hoverText || DEFAULT_HEX.dark.hoverText}
                  oninput={(e) => updateColor('dark', 'hoverText', e.currentTarget.value)}
                />
              </div>
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-xs opacity-70">{m.toolbar_border_color()}</span>
              <div class="flex gap-1">
                <input
                  type="color"
                  class="h-8 w-12 shrink-0 cursor-pointer rounded border border-base-content/20"
                  value={draftColors.dark.borderColor || '#000000'}
                  oninput={(e) => updateColor('dark', 'borderColor', e.currentTarget.value)}
                />
                <input
                  type="text"
                  class="input input-sm w-full rounded border-base-content/20 font-mono text-xs"
                  value={draftColors.dark.borderColor}
                  oninput={(e) => updateColor('dark', 'borderColor', e.currentTarget.value)}
                  placeholder="#"
                />
              </div>
            </label>
          </div>
        </fieldset>
        <div class="flex gap-2 pt-2">
          <Button icon={CheckIcon} text={m.apply()} onclick={applyColors} square={false} size="sm" subtle={false} class="btn-submit" />
          <Button icon={ArrowCounterClockwiseIcon} text={m.reset()} onclick={resetColors} square={false} size="sm" subtle={false} class="btn-outline" />
        </div>
      </div>
    </Setting>
  </div>

  <div id="appearance-preview-setting">
    <Setting icon={LineVerticalIcon} title={m.toolbar_preview()} tip={m.toolbar_preview_tip()}>
    <!-- fixed background, does not change with preview theme -->
    <div id="appearance-preview-container" class="relative rounded-box border border-base-content/10 bg-zinc-200/90">
      <!-- preview theme toggle in corner -->
      <div id="appearance-preview-theme-toggle" class="absolute right-2 top-2 flex items-center gap-2">
        <span class="text-xs opacity-70">{m.preview_theme()}</span>
        <button
          type="button"
          class="btn btn-ghost btn-xs"
          class:btn-active={previewTheme === 'light'}
          onclick={() => (previewTheme = 'light')}
        >
          {m.light_theme()}
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-xs"
          class:btn-active={previewTheme === 'dark'}
          onclick={() => (previewTheme = 'dark')}
        >
          {m.dark_theme()}
        </button>
      </div>

      <!-- toolbar preview: fixed light background; data-theme en el toolbar para que oscuro use colores del tema -->
      <div id="appearance-preview-themed-area" class="min-h-32 overflow-hidden rounded-box bg-zinc-100 py-8">
        <div id="appearance-preview-full-width-box" class="flex h-full min-h-24 w-full items-center justify-center rounded-box bg-zinc-100 p-4">
          <div
            id="appearance-preview-toolbar-wrapper"
            class={previewWrapperClass}
            data-theme={previewTheme}
            style={previewWrapperStyle}
            in:fly={{ y: -10, duration: 100 }}
          >
            <div id="appearance-preview-toolbar-bar" class="flex h-7.5 w-fit overflow-hidden rounded-box text-base-content {previewBarBgClass} {previewBarBlurClass}"
              style={toolbarBarStyle}
            >
              <span class="flex cursor-default items-center opacity-20">
                <LineVerticalIcon class="pointer-events-none size-4" />
              </span>
              {#each visiblePreviewActions as action (action.id)}
                {@const showIcon = action.displayMode !== 'label'}
                {@const showLabel = action.displayMode !== 'icon'}
                <button
                  type="button"
                  class="toolbar-preview-btn flex cursor-pointer items-center gap-1 px-1.5 opacity-75 transition-colors hover:opacity-100 {action.displayMode === 'both' ? 'bg-base-300/50' : ''}"
                  title={action.label}
                  onclick={() => {}}
                >
                  {#if showIcon && action.icon}
                    <Icon icon={action.icon} class="size-4 shrink-0" />
                  {/if}
                  {#if showLabel}
                    <span class="max-w-30 truncate text-xs">{action.label}</span>
                  {/if}
                </button>
              {/each}
              {#if hasOverflow}
                <button
                  type="button"
                  class="toolbar-preview-btn flex h-7.5 cursor-pointer items-center opacity-60 transition-all hover:opacity-100"
                  onclick={() => {}}
                >
                  <DotsThreeVerticalIcon weight="bold" class="size-5" />
                </button>
              {/if}
            </div>
          </div>
        </div>
      </div>
    </div>
    </Setting>
  </div>
</div>

<style>
  /* Hover en vista previa usa siempre las variables (default o custom) para coincidir con los widgets */
  :global(.toolbar-preview-custom .toolbar-preview-btn:hover) {
    background-color: var(--toolbar-hover-bg) !important;
    color: var(--toolbar-hover-text) !important;
  }
</style>
