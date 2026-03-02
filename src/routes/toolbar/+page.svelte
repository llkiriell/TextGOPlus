<script lang="ts">
  import { Icon } from '$lib/components';
  import { CLIPBOARD_MARK, PROMPT_MARK, SCRIPT_MARK, SEARCHER_MARK } from '$lib/constants';
  import { addToClipboardHistory, truncateClipboardText } from '$lib/clipboard';
  import { CONVERT_ACTIONS, DEFAULT_ACTIONS, execute, GENERAL_ACTIONS, PROCESS_ACTIONS } from '$lib/executor';
  import { m } from '$lib/paraglide/messages';
  import {
    clipboardHistory,
    clipboardLastCopiedAt,
    clipboardPinned,
    clipboardSize,
    pasteHideWhenNoRecent,
    prompts,
    scripts,
    searchers,
    toolbarAppearance,
    toolbarCustomColors,
    toolbarPopupTheme
  } from '$lib/stores.svelte';
  import type { Rule, WindowPlacement } from '$lib/types';
  import { invoke } from '@tauri-apps/api/core';
  import { LogicalPosition, LogicalSize } from '@tauri-apps/api/dpi';
  import { listen } from '@tauri-apps/api/event';
  import { Image } from '@tauri-apps/api/image';
  import { IconMenuItem, Menu, PredefinedMenuItem } from '@tauri-apps/api/menu';
  import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window';
  import { type } from '@tauri-apps/plugin-os';
  import { memoize } from 'es-toolkit/function';
  import type { IconComponentProps } from 'phosphor-svelte';
  import {
    CaretDownIcon,
    ClipboardTextIcon,
    CodeIcon,
    DotsThreeVerticalIcon,
    LineVerticalIcon,
    MagnifyingGlassIcon,
    RobotIcon
  } from 'phosphor-svelte';
  import type { Component } from 'svelte';
  import { mount, onMount, tick, unmount } from 'svelte';
  import { fly } from 'svelte/transition';

  // resolved theme (light/dark) for custom colors
  const resolvedTheme = $derived(
    toolbarPopupTheme.current === 'system'
      ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : toolbarPopupTheme.current
  );
  const toolbarColors = $derived(toolbarCustomColors.current[resolvedTheme as 'light' | 'dark']);

  const toolbarBorderColor = $derived(String(toolbarColors.borderColor ?? '').trim());
  const toolbarWrapperStyle = $derived.by(() => {
    const parts: string[] = [];
    if (toolbarBorderColor) parts.push(`border: 1px solid ${toolbarBorderColor}`);
    if (toolbarColors.hoverBg) parts.push(`--toolbar-hover-bg: ${toolbarColors.hoverBg}`);
    if (toolbarColors.hoverText) parts.push(`--toolbar-hover-text: ${toolbarColors.hoverText}`);
    return parts.length ? parts.join('; ') : undefined;
  });

  /** Estilos del dropdown para respetar colores del toolbar (Apariencia) */
  const clipboardDropdownStyle = $derived.by(() => {
    const parts: string[] = [];
    if (toolbarColors.bg) parts.push(`background: ${toolbarColors.bg}f2`);
    if (toolbarColors.text) parts.push(`color: ${toolbarColors.text}`);
    if (toolbarBorderColor) parts.push(`border-color: ${toolbarBorderColor}`);
    if (toolbarColors.hoverBg) parts.push(`--toolbar-hover-bg: ${toolbarColors.hoverBg}`);
    if (toolbarColors.hoverText) parts.push(`--toolbar-hover-text: ${toolbarColors.hoverText}`);
    return parts.length ? parts.join('; ') : undefined;
  });
  const clipboardDropdownHasCustomHover = $derived(!!(toolbarColors.hoverBg || toolbarColors.hoverText));

  // apply toolbar/popup theme when store loads or changes
  $effect(() => {
    const value = toolbarPopupTheme.current;
    const resolved = value === 'system'
      ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : value;
    document.documentElement.setAttribute('data-theme', resolved);
    getCurrentWindow().setTheme(resolved as import('@tauri-apps/api/window').Theme);
  });

  // update dropdown position when it opens (for fixed positioning)
  $effect(() => {
    if (!clipboardDropdownOpen || !clipboardDropdownRef) {
      clipboardDropdownPos = null;
      return;
    }
    tick().then(() => {
      const rect = clipboardDropdownRef?.getBoundingClientRect();
      if (rect) {
        clipboardDropdownPos = { left: rect.left, top: rect.bottom + 6 };
      }
    });
  });

  // resize window when clipboard dropdown opens/closes so dropdown is visible
  $effect(() => {
    const open = clipboardDropdownOpen;
    if (!open) {
      clipboardDropdownPos = null;
      if (baseWindowHeight > 0 && container) {
        tick().then(async () => {
          try {
            const visible = await currentWindow.isVisible();
            if (!visible) return;
            const dpr = window.devicePixelRatio;
            const scale = await currentWindow.scaleFactor();
            const rect = container.getBoundingClientRect();
            const width = (rect.width + 10) * dpr / scale;
            await currentWindow.setSize(new LogicalSize(width, baseWindowHeight));
          } catch {
            /* window may be hidden */
          }
        });
      }
      return;
    }
    tick().then(() => tick()).then(async () => {
      if (!container) return;
      try {
        const dpr = window.devicePixelRatio;
        const scale = await currentWindow.scaleFactor();
        const rect = container.getBoundingClientRect();
        baseWindowHeight = (rect.height + 10) * dpr / scale;
        const dropdownRect = clipboardDropdownEl?.getBoundingClientRect();
        const dropdownHeight = dropdownRect
          ? (dropdownRect.height + 24) * dpr / scale
          : 180;
        const totalHeight = baseWindowHeight + dropdownHeight;
        const dropdownWidth = dropdownRect?.width ?? 208;
        const dropdownLeft = clipboardDropdownPos?.left ?? 0;
        const minWidthForDropdown = dropdownLeft + dropdownWidth + 24;
        const width = Math.max(rect.width + 10, minWidthForDropdown) * dpr / scale;
        await currentWindow.setSize(new LogicalSize(width, totalHeight));
      } catch {
        /* resize may fail if window is hidden */
      }
    });
  });

  // maximum visible actions in toolbar
  const MAX_VISIBLE_ACTIONS = 6;

  // operating system type
  const osType = type();

  // current window
  const currentWindow = getCurrentWindow();

  // toolbar initialized state
  let initialized = $state(false);

  // main container element
  let container: HTMLDivElement | null = $state(null);

  // current text selection
  let selection: string = $state('');

  // track if mouse is inside toolbar
  let mouseEntered = $state(true);

  // whether the clipboard main paste button is visible (respects pasteHideWhenNoRecent)
  let clipboardMainButtonVisible = $state(true);

  // clipboard dropdown open state
  let clipboardDropdownOpen = $state(false);
  let clipboardDropdownRef: HTMLDivElement | null = $state(null);
  let clipboardDropdownEl: HTMLUListElement | null = $state(null);
  let clipboardDropdownWrapper: HTMLDivElement | null = $state(null);
  let clipboardDropdownPos = $state<{ left: number; top: number } | null>(null);
  let baseWindowHeight = 0;

  // toolbar action type
  type Action = {
    id: string;
    icon?: Component<IconComponentProps> | string;
    label: string;
    rule: Rule;
  };

  // matched actions to display
  let actions: Action[] = $state([]);
  let visibleActions: Action[] = $derived(actions.slice(0, MAX_VISIBLE_ACTIONS));
  let overflowActions: Action[] = $derived(actions.slice(MAX_VISIBLE_ACTIONS));

  // custom action types
  let actionTypes = $derived([
    {
      mark: SCRIPT_MARK,
      collection: scripts.current,
      defaultIcon: CodeIcon
    },
    {
      mark: PROMPT_MARK,
      collection: prompts.current,
      defaultIcon: RobotIcon
    },
    {
      mark: SEARCHER_MARK,
      collection: searchers.current,
      defaultIcon: MagnifyingGlassIcon
    }
  ]);

  // memoized function to find built-in action
  const findBuiltinAction = memoize((action: string) =>
    [...DEFAULT_ACTIONS, ...GENERAL_ACTIONS, ...CONVERT_ACTIONS, ...PROCESS_ACTIONS].find((a) => a.value === action)
  );

  /**
   * Map rule to toolbar action.
   *
   * @param rule - rule object
   */
  function mapToAction(rule: Rule): Action | undefined {
    const actionId = rule.action;

    // check for custom action types
    for (const type of actionTypes) {
      if (actionId.startsWith(type.mark)) {
        const itemId = actionId.substring(type.mark.length);
        const item = type.collection.find((i) => i.id === itemId);
        if (item) {
          return {
            id: actionId,
            icon: item.icon || type.defaultIcon,
            label: itemId,
            rule: rule
          };
        }
      }
    }

    // check for built-in action
    const builtin = findBuiltinAction(actionId);
    if (builtin) {
      return {
        id: actionId,
        icon: builtin.icon,
        label: builtin.label,
        rule: rule
      };
    }

    return undefined;
  }

  /**
   * Setup toolbar with given rules and selection.
   *
   * @param data - toolbar setup data
   */
  async function setup(data: { rules: Rule[]; selection: string }) {
    if (!data || !data.rules || !Array.isArray(data.rules)) {
      return;
    }

    // update current selection
    selection = data.selection || '';

    // map rules to actions
    actions = data.rules.map(mapToAction).filter((a) => !!a);
    clipboardMainButtonVisible = true;
    for (const action of actions) {
      if (action.id === CLIPBOARD_MARK) {
        const clipboardText = await invoke<string>('get_clipboard_text');
        if (clipboardText?.trim()) {
          addToClipboardHistory(clipboardText);
          action.label = truncateClipboardText(clipboardText);
        } else {
          const last = clipboardHistory.current[0];
          action.label = last ? truncateClipboardText(last) : m.clipboard_empty();
        }
        if (pasteHideWhenNoRecent.current) {
          const last = clipboardLastCopiedAt.current;
          clipboardMainButtonVisible = last > 0 && Date.now() - last < 60_000;
        }
      } else if (action.rule.preview) {
        const result = await execute(action.rule, selection);
        if (result) {
          action.label = result;
        } else {
          action.rule.preview = false;
        }
      }
    }

    // mark as initialized
    initialized = true;

    // resize window to fit content after actions are updated
    await tick();
    if (container) {
      try {
        const rect = container.getBoundingClientRect();
        const dpr = window.devicePixelRatio;
        const scale = await currentWindow.scaleFactor();
        const width = ((rect.width + 10) * dpr) / scale;
        const height = ((rect.height + 10) * dpr) / scale;
        baseWindowHeight = height;
        currentWindow.setSize(new LogicalSize(width, height));
      } catch (error) {
        console.error(`Failed to resize window: ${error}`);
      }
    }
  }

  /**
   * Paste last clipboard text (main button action).
   */
  async function pasteLastClipboard(action: Action) {
    const lastText = clipboardHistory.current[0] || '';
    const placement = await windowPlacement();
    await executeClipboardAction(action, lastText, placement);
  }

  /**
   * Toggle clipboard dropdown (dropdown button in grouped button).
   */
  function toggleClipboardDropdown() {
    clipboardDropdownOpen = !clipboardDropdownOpen;
  }

  /**
   * Show native clipboard menu (used when clipboard is in overflow menu).
   */
  async function showClipboardNativeMenu(action: Action) {
    try {
      const placement = await windowPlacement();
      const lastText = clipboardHistory.current[0] || '';
      const historyItems = clipboardHistory.current.slice(1, clipboardSize.current);
      const pinnedItems = clipboardPinned.current;
      const clipIcon = await iconToImage(ClipboardTextIcon);

      const menuItems = [
        await IconMenuItem.new({
          id: 'clipboard-last',
          text: lastText ? truncateClipboardText(lastText) : m.clipboard_last_copied(),
          icon: clipIcon,
          action: () => executeClipboardAction(action, lastText, placement)
        }),
        await PredefinedMenuItem.new({ item: 'Separator' })
      ];

      for (let i = 0; i < historyItems.length; i++) {
        const text = historyItems[i];
        if (!text) continue;
        menuItems.push(
          await IconMenuItem.new({
            id: `clipboard-history-${i}`,
            text: truncateClipboardText(text),
            icon: clipIcon,
            action: () => executeClipboardAction(action, text, placement)
          })
        );
      }

      if (pinnedItems.length > 0) {
        menuItems.push(await PredefinedMenuItem.new({ item: 'Separator' }));
        for (let i = 0; i < pinnedItems.length; i++) {
          const item = pinnedItems[i];
          menuItems.push(
            await IconMenuItem.new({
              id: `clipboard-pinned-${item.id}`,
              text: `${i + 1}. ${truncateClipboardText(item.keyword || item.text)}`,
              icon: clipIcon,
              action: () => executeClipboardAction(action, item.text, placement)
            })
          );
        }
      }

      const menu = await Menu.new({ items: menuItems });
      const size = await currentWindow.innerSize();
      const scale = await currentWindow.scaleFactor();
      const pos = new LogicalPosition(size.width / scale / 2 - 80, 32);
      await menu.popup(pos, currentWindow);
    } catch (error) {
      console.error(`Failed to show clipboard menu: ${error}`);
    }
  }

  async function executeClipboardAction(action: Action, text: string, placement?: WindowPlacement) {
    try {
      clipboardDropdownOpen = false;
      await currentWindow.hide();
      const placementRes = placement ?? (await windowPlacement());
      await execute(action.rule, text, placementRes);
    } catch (error) {
      console.error(`Failed to execute clipboard action: ${error}`);
    }
  }

  /**
   * Show more actions in overflow menu.
   */
  async function showMoreActions() {
    try {
      // create menu items with icons
      const menu = await Menu.new({
        items: await Promise.all(
          overflowActions.map(async (action) => {
            const isClipboard = action.id === CLIPBOARD_MARK;
            return await IconMenuItem.new({
              id: action.id,
              text: action.label,
              icon: await iconToImage(action.icon),
              action: () => (isClipboard ? showClipboardNativeMenu(action) : executeAction(action))
            });
          })
        )
      });

      // calculate bottom-right corner position
      const size = await currentWindow.innerSize();
      const scale = await currentWindow.scaleFactor();
      const width = size.width / scale;
      const height = size.height / scale;
      const bottomRightPosition = new LogicalPosition(width - 32, height - 2);

      // popup menu at bottom-right corner of toolbar window
      await menu.popup(bottomRightPosition, currentWindow);
    } catch (error) {
      console.error(`Failed to show more actions menu: ${error}`);
    }
  }

  /**
   * Convert icon component or base64 string to menu item image.
   *
   * @param icon - action icon
   */
  async function iconToImage(icon: Component<IconComponentProps> | string | undefined): Promise<Image | undefined> {
    if (!icon) {
      return undefined;
    }

    // create a temporary container to render the icon
    const tempElement = document.createElement('div');

    // render the Icon component using mount function
    const iconComponent = mount(Icon, {
      target: tempElement,
      props: { icon }
    });

    // wait for rendering to complete
    await tick();

    try {
      // get the svg or img element
      const svg = tempElement.querySelector('svg');
      const img = tempElement.querySelector('img');
      if (!svg && !img) {
        return undefined;
      }

      // set fill color for SVG icons
      if (svg && osType === 'macos') {
        // detect if system is in dark mode
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        svg.style.color = prefersDark ? '#ffffff' : '#000000';
      }

      // create URL for the icon
      let url: string;
      if (svg) {
        // handle SVG element
        const svgData = new XMLSerializer().serializeToString(svg);
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        url = URL.createObjectURL(svgBlob);
      } else if (img) {
        // handle base64 image
        url = img.src;
      } else {
        return undefined;
      }

      // create canvas to draw the icon
      const canvas = document.createElement('canvas');
      const size = 32;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        if (svg) {
          URL.revokeObjectURL(url);
        }
        return undefined;
      }

      // load image from URL
      const imageEl = new window.Image();
      await new Promise<void>((resolve, reject) => {
        imageEl.onload = () => resolve();
        imageEl.onerror = reject;
        imageEl.src = url;
      });

      // cleanup URL object
      if (svg) {
        URL.revokeObjectURL(url);
      }

      // draw image onto canvas
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(imageEl, 0, 0, size, size);

      // get RGBA pixel data
      const imageData = ctx.getImageData(0, 0, size, size);
      const rgbaBytes = new Uint8Array(imageData.data);

      // create menu item image from pixel data
      return await Image.new(rgbaBytes, size, size);
    } catch (error) {
      console.error(`Failed to convert icon to Image: ${error}`);
      return undefined;
    } finally {
      // cleanup component and temp container
      unmount(iconComponent);
      tempElement.remove();
    }
  }

  /**
   * Get current window placement information.
   */
  async function windowPlacement(): Promise<WindowPlacement> {
    const outerPosition = await currentWindow.outerPosition();
    const scaleFactor = await currentWindow.scaleFactor();
    const monitor = await currentMonitor();
    return {
      screenSize: monitor?.size.toLogical(scaleFactor),
      screenPosition: monitor?.position.toLogical(scaleFactor),
      windowPosition: outerPosition.toLogical(scaleFactor)
    };
  }

  /**
   * Handle action click event.
   *
   * @param action - toolbar action
   */
  async function executeAction(action: Action) {
    try {
      // get current window placement
      const placement = await windowPlacement();
      // hide the toolbar window
      await currentWindow.hide();

      if (action.rule.preview) {
        if (action.rule.outputMode === 'replace') {
          // replace selection with preview text
          await invoke('enter_text', {
            text: action.label,
            clipboard: action.rule.clipboard
          });
        } else if (action.rule.outputMode === 'popup') {
          // show popup with preview text
          await invoke('show_popup_sameplace', {
            payload: JSON.stringify({
              id: crypto.randomUUID(),
              result: action.label,
              copyOnPopup: action.rule.clipboard
            }),
            placement: placement
          });
        } else if (action.rule.outputMode === undefined && action.rule.clipboard) {
          // copy preview text to clipboard
          await invoke('set_clipboard_text', { text: action.label });
        }
      } else {
        // execute the action normally
        await execute(action.rule, selection, placement);
      }
    } catch (error) {
      console.error(`Failed to execute action: ${error}`);
    }
  }

  /** Portal: mueve el nodo a body para evitar que el dropdown afecte el render del toolbar */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        node.remove();
      }
    };
  }

  onMount(async () => {
    // mark toolbar as initialized
    await invoke('mark_toolbar_initialized');
  });

  onMount(() => {
    // listen to window show/hide events
    const unlistenWindowShow = listen<string>('show-toolbar', (event) => {
      initialized = false;
      clipboardDropdownOpen = false;
      setup(JSON.parse(event.payload)).then(() => {
        // show window without focusing
        currentWindow.isVisible().then((visible) => {
          if (!visible) {
            invoke('show_toolbar_regardless');
          }
        });
      });
    });
    const unlistenWindowHide = listen('hide-toolbar', () => {
      initialized = false;
      clipboardDropdownOpen = false;
    });

    // listen to mouse enter/exit events
    const unlistenMouseEntered = listen('toolbar-entered', () => {
      mouseEntered = true;
    });
    const unlistenMouseExited = listen('toolbar-exited', () => {
      mouseEntered = false;
    });

    return () => {
      unlistenWindowShow.then((fn) => fn());
      unlistenWindowHide.then((fn) => fn());
      unlistenMouseExited.then((fn) => fn());
      unlistenMouseEntered.then((fn) => fn());
    };
  });
</script>

<svelte:window
  onclick={(event) => {
    if (!clipboardDropdownOpen || !(event.target instanceof Node)) return;
    const inTrigger = clipboardDropdownRef?.contains(event.target);
    const inDropdown = clipboardDropdownWrapper?.contains(event.target);
    if (!inTrigger && !inDropdown) {
      clipboardDropdownOpen = false;
    }
  }}
/>
<main class="bg-transparent p-1 select-none">
  {#if initialized && actions.length > 0}
    <div
      class="toolbar-custom-colors w-fit overflow-hidden rounded-box {!toolbarBorderColor ? 'border border-base-content/10' : ''} {toolbarAppearance.current.shadow ? 'shadow-sm' : ''} {toolbarColors.hoverBg ? 'toolbar-has-custom-hover-bg' : ''} {toolbarColors.hoverText ? 'toolbar-has-custom-hover-text' : ''}"
      style={toolbarWrapperStyle}
      in:fly={{ y: -10, duration: 100 }}
    >
      <div
        class="flex h-7.5 w-fit overflow-hidden {toolbarAppearance.current.opaque ? 'bg-base-200' : 'bg-base-200/95'} {toolbarAppearance.current.blur ? 'backdrop-blur-xl' : 'backdrop-blur-sm'}"
        style={[
          toolbarColors.bg ? `background: ${toolbarColors.bg}${toolbarAppearance.current.opaque ? 'ff' : 'f2'}` : '',
          toolbarColors.text ? `color: ${toolbarColors.text}` : '',
          `font-weight: ${toolbarAppearance.current.fontWeight ?? 400}`
        ]
          .filter(Boolean)
          .join('; ') || undefined}
        bind:this={container}
      >
        <span
          class="flex cursor-grabbing items-center opacity-20 transition-opacity"
          class:hover:opacity-90={mouseEntered}
          data-tauri-drag-region
        >
          <LineVerticalIcon class="pointer-events-none size-4" />
        </span>
        {#each visibleActions as action (action.id)}
          {@const showIcon = action.rule.displayMode !== 'label'}
          {@const showLabel = action.rule.displayMode !== 'icon'}
          {@const isClipboard = action.id === CLIPBOARD_MARK}
          {#if isClipboard}
            <div
              class="toolbar-clipboard-group join rounded-field"
              bind:this={clipboardDropdownRef}
            >
              {#if clipboardMainButtonVisible}
                <button
                  class="toolbar-custom-btn join-item flex cursor-pointer items-center gap-1 rounded-r-none border-r border-base-content/10 px-1.5 transition-colors hover:bg-btn-hover hover:text-primary"
                  onclick={() => pasteLastClipboard(action)}
                  title={action.label}
                >
                  {#if showIcon && action.icon}
                    <Icon icon={action.icon} class="size-4 shrink-0" />
                  {/if}
                  {#if showLabel}
                    <span class="max-w-30 truncate text-xs opacity-75">{action.label}</span>
                  {/if}
                </button>
              {/if}
              <button
                class="toolbar-custom-btn join-item flex h-7.5 cursor-pointer items-center justify-center {clipboardMainButtonVisible ? 'rounded-l-none' : 'rounded-field'} px-1 transition-colors hover:bg-btn-hover hover:text-primary"
                onclick={(e) => {
                  e.stopPropagation();
                  toggleClipboardDropdown();
                }}
                title={m.clipboard_action()}
                type="button"
              >
                <CaretDownIcon class="size-4 shrink-0" />
              </button>
            </div>
          {:else}
            <button
              class="toolbar-custom-btn flex cursor-pointer items-center gap-1 px-1.5 transition-colors hover:bg-btn-hover hover:text-primary"
              onclick={() => executeAction(action)}
              title={action.label}
            >
              {#if showIcon && action.icon}
                <Icon icon={action.icon} class="size-4 shrink-0" />
              {/if}
              {#if showLabel}
                <span class="max-w-30 truncate text-xs opacity-75">{action.label}</span>
              {/if}
            </button>
          {/if}
        {/each}
        {#if overflowActions.length > 0}
          <button
            class="toolbar-custom-btn h-7.5 cursor-pointer opacity-60 transition-all hover:bg-btn-hover hover:opacity-100"
            onclick={showMoreActions}
          >
            <DotsThreeVerticalIcon weight="bold" class="size-5" />
          </button>
        {/if}
      </div>
    </div>
    {#if clipboardDropdownOpen && clipboardDropdownPos}
      {@const lastText = clipboardHistory.current[0] || ''}
      {@const historyItems = clipboardHistory.current.slice(1, clipboardSize.current)}
      {@const pinnedItems = clipboardPinned.current}
      <div
        use:portal
        class="toolbar-clipboard-dropdown-wrapper"
        style="position: fixed; left: {clipboardDropdownPos.left}px; top: {clipboardDropdownPos.top}px; z-index: 9999;"
        bind:this={clipboardDropdownWrapper}
      >
        <ul
          class="toolbar-clipboard-dropdown flex min-w-52 max-w-72 list-none flex-col gap-0.5 overflow-hidden rounded-lg border border-solid p-1.5 {!toolbarColors.bg ? 'bg-base-100' : ''} {!toolbarColors.text ? 'text-base-content' : ''} {!toolbarBorderColor ? 'border-border' : ''} {clipboardDropdownHasCustomHover ? 'toolbar-dropdown-has-custom-hover' : ''}"
          style={clipboardDropdownStyle}
          role="menu"
          bind:this={clipboardDropdownEl}
        >
          <li role="none">
            <button
              class="toolbar-clipboard-dropdown-item flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm {!clipboardDropdownHasCustomHover ? 'hover:bg-base-200' : ''}"
              role="menuitem"
              onclick={() => { const a = actions.find((x) => x.id === CLIPBOARD_MARK); a && executeClipboardAction(a, lastText); }}
            >
              <ClipboardTextIcon class="size-4 shrink-0 opacity-70" />
              <span class="truncate">
                {lastText ? truncateClipboardText(lastText) : m.clipboard_last_copied()}
              </span>
            </button>
          </li>
          {#if historyItems.length > 0 || pinnedItems.length > 0}
            <li class="my-0.5 border-t border-border" style={toolbarBorderColor ? `border-color: ${toolbarBorderColor}` : undefined} role="separator"></li>
          {/if}
          {#each historyItems as text, i (i)}
            {#if text}
              <li role="none">
                <button
                  class="toolbar-clipboard-dropdown-item flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm {!clipboardDropdownHasCustomHover ? 'hover:bg-base-200' : ''}"
                  role="menuitem"
                  onclick={() => { const a = actions.find((x) => x.id === CLIPBOARD_MARK); a && executeClipboardAction(a, text); }}
                >
                  <ClipboardTextIcon class="size-4 shrink-0 opacity-50" />
                  <span class="truncate">{truncateClipboardText(text)}</span>
                </button>
              </li>
            {/if}
          {/each}
          {#if pinnedItems.length > 0}
            <li class="my-0.5 border-t border-border" style={toolbarBorderColor ? `border-color: ${toolbarBorderColor}` : undefined} role="separator"></li>
            {#each pinnedItems as item, i (item.id)}
              <li role="none">
                <button
                  class="toolbar-clipboard-dropdown-item flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm {!clipboardDropdownHasCustomHover ? 'hover:bg-base-200' : ''}"
                  role="menuitem"
                  onclick={() => { const a = actions.find((x) => x.id === CLIPBOARD_MARK); a && executeClipboardAction(a, item.text); }}
                >
                  <span class="flex size-4 shrink-0 items-center justify-center text-xs font-medium opacity-70">{i + 1}</span>
                  <span class="truncate" title={item.text}>{truncateClipboardText(item.keyword || item.text)}</span>
                </button>
              </li>
            {/each}
          {/if}
        </ul>
      </div>
    {/if}
  {/if}
</main>

<style>
  :global {
    html,
    body {
      background: transparent;
    }
  }
  :global(.toolbar-custom-colors) {
    contain: layout paint;
    isolation: isolate;
    border-radius: var(--radius-box, 0.5rem);
  }
  :global(.toolbar-custom-colors.toolbar-has-custom-hover-bg .toolbar-custom-btn:hover) {
    background-color: var(--toolbar-hover-bg) !important;
  }
  :global(.toolbar-custom-colors.toolbar-has-custom-hover-text .toolbar-custom-btn:hover) {
    color: var(--toolbar-hover-text) !important;
  }
  .toolbar-clipboard-group {
    position: relative;
  }
  .toolbar-clipboard-group .join-item:first-child {
    border-top-left-radius: inherit;
    border-bottom-left-radius: inherit;
  }
  .toolbar-clipboard-group .join-item:last-child {
    border-top-right-radius: inherit;
    border-bottom-right-radius: inherit;
  }
  :global(.toolbar-clipboard-dropdown) {
    border-radius: 0.5rem;
    box-shadow: none;
    cursor: pointer;
  }
  :global(.toolbar-clipboard-dropdown-item) {
    cursor: pointer;
  }
  :global(.toolbar-dropdown-has-custom-hover .toolbar-clipboard-dropdown-item:hover) {
    background-color: var(--toolbar-hover-bg, var(--color-base-200)) !important;
    color: var(--toolbar-hover-text, inherit) !important;
  }
</style>
