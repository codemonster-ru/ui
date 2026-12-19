export const modalExamples: Set<string>;
export const skeletonLoadDelay: number;
export const showcaseWrappingLabelStyle: string;
export function showcaseExamplePrefix(id: string): string;
export function scopeShowcaseAttribute(name: string, value: string, prefix: string): string;
export function handleShowcaseDemoClick(demo: HTMLElement, event: MouseEvent): void;
export function mountShowcaseWidthControls(demo: HTMLElement): (() => void) | undefined;
export function mountShowcasePaginationAnnouncement(demo: HTMLElement): (() => void) | undefined;
export function isShowcaseValueValid(slug: string, value: unknown): boolean;
