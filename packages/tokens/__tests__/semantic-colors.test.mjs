import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cmPrimitiveColorTokenNames,
  cmSemanticColorTokenNames,
  cmSemanticDarkColorTokens,
  cmSemanticLightColorTokens,
} from '../dist/index.js';

function cssNameToTokenName(name) {
  return name.replace(/^--cm-/, '').replace(/-([a-z0-9])/g, (_, character) => character.toUpperCase());
}

test('defines complete immutable semantic color modes', () => {
  assert.equal(cmSemanticColorTokenNames.length, 85);
  assert.equal(new Set(cmSemanticColorTokenNames).size, 85);
  assert.deepEqual(Object.keys(cmSemanticLightColorTokens), [...cmSemanticColorTokenNames]);
  assert.deepEqual(Object.keys(cmSemanticDarkColorTokens), [...cmSemanticColorTokenNames]);
  assert.equal(Object.isFrozen(cmSemanticColorTokenNames), true);
  assert.equal(Object.isFrozen(cmSemanticLightColorTokens), true);
  assert.equal(Object.isFrozen(cmSemanticDarkColorTokens), true);
});

test('uses owned primitive references and keeps two shared mix operands concrete', () => {
  const primitiveNames = new Set(cmPrimitiveColorTokenNames);
  const concreteOperands = {
    light: { colorBackgroundSurfaceActive: '#e5e5e5' },
    dark: { colorBackgroundSurfaceHover: '#393939' },
  };

  for (const [mode, tokens] of [
    ['light', cmSemanticLightColorTokens],
    ['dark', cmSemanticDarkColorTokens],
  ]) {
    for (const [name, value] of Object.entries(tokens)) {
      if (Object.hasOwn(concreteOperands[mode], name)) {
        assert.equal(
          value,
          concreteOperands[mode][name],
          `${mode}.${name} is a concrete color for WebKit composition.`,
        );
        continue;
      }
      const references = [...value.matchAll(/var\((--cm-[a-z0-9-]+)\)/g)].map((match) => match[1]);
      assert.ok(references.length > 0, `${mode}.${name} must reference an owned primitive.`);
      for (const reference of references) {
        assert.ok(primitiveNames.has(cssNameToTokenName(reference)), `${mode}.${name} has unknown ${reference}.`);
      }
    }
  }
});

test('keeps light and dark values mode-specific without changing the role contract', () => {
  const differingNames = cmSemanticColorTokenNames.filter(
    (name) => cmSemanticLightColorTokens[name] !== cmSemanticDarkColorTokens[name],
  );

  assert.ok(differingNames.length > 70);
});

test('keeps filled primary actions neutral in each theme', () => {
  assert.equal(cmSemanticLightColorTokens.colorInteractivePrimaryBackground, 'var(--cm-palette-neutral-750)');
  assert.equal(cmSemanticLightColorTokens.colorInteractivePrimaryForeground, 'var(--cm-palette-neutral-0)');
  assert.equal(cmSemanticDarkColorTokens.colorInteractivePrimaryBackground, 'var(--cm-palette-neutral-100)');
  assert.equal(cmSemanticDarkColorTokens.colorInteractivePrimaryForeground, 'var(--cm-palette-neutral-800)');
});

test('defines the keyboard focus tone for each theme', () => {
  assert.equal(cmSemanticLightColorTokens.colorFocusRing, 'var(--cm-palette-primary-500)');
  assert.equal(cmSemanticDarkColorTokens.colorFocusRing, 'var(--cm-palette-primary-300)');
});
