export function mountLayoutRecipes(root: HTMLElement): () => void;
export function revealLayoutPreview(content: Element | null, containScroll?: boolean): Promise<void>;
export function enableAuthPreview(form: HTMLFormElement | null): void;
export function fitShellPreviewForLayout(
  frame: HTMLIFrameElement,
  layout: string,
  selectWidth: (width: string) => void,
): void;
export function followShellPreview(
  slug: 'app-shell' | 'document-layout',
  update: (layout: string, options: string[]) => void,
): void;
export function restoreLayoutPreviewControls(
  frame: HTMLIFrameElement,
  selectWidth: (width: string) => void,
  selectAside: (position: 'left' | 'right') => void,
): () => void;
export function followSetupPreview(update: (position: 'left' | 'right') => void): void;
export function scrollWarehouseWithArrows(event: KeyboardEvent): void;
export function mountWarehousePagination(root: HTMLElement): void;
