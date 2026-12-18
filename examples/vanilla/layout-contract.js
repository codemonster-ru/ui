import { followShowcaseFrameTheme } from './showcase-theme.js';
import { createRuntime } from './runtime.js';

followShowcaseFrameTheme(() => {}, true);
createRuntime().start(document);
