import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import CmButton from './CmButton.vue';

describe('CmButton', () => {
  it('renders the contract defaults', () => {
    const wrapper = mount(CmButton, {
      slots: { default: 'Save' },
    });

    expect((wrapper.element as Element).tagName).toBe('BUTTON');
    expect(wrapper.classes()).toEqual(['cm-button', 'cm-button--primary', 'cm-button--md']);
    expect(wrapper.attributes('type')).toBe('button');
    expect(wrapper.find('.cm-button__label').text()).toBe('Save');
  });

  it.each(['submit', 'reset'] as const)('renders variants, sizes, type=%s, and disabled state', (type) => {
    const wrapper = mount(CmButton, {
      props: {
        variant: 'danger',
        size: 'lg',
        type,
        disabled: true,
      },
    });

    expect(wrapper.classes()).toEqual(['cm-button', 'cm-button--danger', 'cm-button--lg']);
    expect(wrapper.attributes()).toMatchObject({ type, disabled: '' });
  });

  it('merges classes and forwards safe root attributes', () => {
    const wrapper = mount(CmButton, {
      attrs: {
        class: ['consumer-button', { featured: true }],
        id: 'save',
        'data-testid': 'save-button',
      },
    });

    expect(wrapper.classes()).toEqual([
      'cm-button',
      'cm-button--primary',
      'cm-button--md',
      'consumer-button',
      'featured',
    ]);
    expect(wrapper.attributes()).toMatchObject({ id: 'save', 'data-testid': 'save-button' });
  });

  it('uses square icon geometry and owns the accessible name in icon-only mode', async () => {
    const wrapper = mount(CmButton, {
      props: { iconOnly: true, label: 'Settings', size: 'sm', block: true },
      attrs: {
        role: 'menuitem',
        'aria-label': 'Other name',
        'aria-labelledby': 'external',
        '^aria-labelledby': 'forced-external',
        '.ariaLabelledByElements': [document.createElement('span')],
      },
      slots: { default: '<svg />', leading: 'Ignored', trailing: 'Ignored' },
    });
    expect(wrapper.classes()).toEqual(['cm-icon-button', 'cm-icon-button--primary', 'cm-icon-button--sm']);
    expect(wrapper.attributes('aria-label')).toBe('Settings');
    expect(wrapper.attributes('role')).toBe('menuitem');
    expect(wrapper.attributes('aria-labelledby')).toBeUndefined();
    expect(wrapper.get('.cm-icon-button__icon').attributes('aria-hidden')).toBe('true');
    expect(wrapper.text()).toBe('');
    await wrapper.setProps({ loading: true });
    expect(wrapper.get('.cm-icon-button__icon').classes()).toContain('cm-button__spinner');
    expect(wrapper.attributes()).toMatchObject({ 'aria-label': 'Settings', 'aria-busy': 'true', disabled: '' });
  });

  it.each([undefined, '   '])('rejects a missing or blank icon-only label (%s)', (label) => {
    expect(() => mount(CmButton, { props: { iconOnly: true, label } })).toThrow('non-empty label');
  });

  it('renders named icon regions around the label', () => {
    const wrapper = mount(CmButton, {
      slots: {
        leading: '<span aria-hidden="true">←</span>',
        default: 'Move',
        trailing: '<span aria-hidden="true">→</span>',
      },
    });

    expect(wrapper.find('.cm-button__leading').html()).toBe(
      '<span class="cm-button__leading"><span aria-hidden="true">←</span></span>',
    );
    expect(wrapper.find('.cm-button__label').text()).toBe('Move');
    expect(wrapper.find('.cm-button__trailing').html()).toBe(
      '<span class="cm-button__trailing"><span aria-hidden="true">→</span></span>',
    );
  });

  it('renders loading state in place of leading content', () => {
    const wrapper = mount(CmButton, {
      props: { loading: true },
      attrs: { 'aria-busy': 'false' },
      slots: {
        leading: '<span>authored icon</span>',
        default: 'Save',
      },
    });

    expect(wrapper.attributes()).toMatchObject({ disabled: '', 'aria-busy': 'true' });
    expect(wrapper.find('.cm-button__spinner').attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('.cm-button__spinner-svg').attributes()).toMatchObject({
      viewBox: '0 0 50 50',
      focusable: 'false',
    });
    expect(wrapper.find('.cm-button__spinner-track').attributes()).toMatchObject({
      cx: '25',
      cy: '25',
      r: '20',
      'stroke-width': '5',
    });
    expect(wrapper.find('.cm-button__spinner-value').attributes()).toMatchObject({
      cx: '25',
      cy: '25',
      r: '20',
      'stroke-width': '5',
    });
    expect(wrapper.find('.cm-button__leading').exists()).toBe(false);
    expect(wrapper.find('.cm-button__label').text()).toBe('Save');
  });

  it('renders a non-empty href as an enabled link', async () => {
    const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
    const wrapper = mount(CmButton, {
      props: { href: '/docs', variant: 'ghost', type: 'submit' },
      attrs: { onClick },
      slots: { default: 'Documentation' },
    });

    expect((wrapper.element as Element).tagName).toBe('A');
    expect(wrapper.attributes()).toMatchObject({ href: '/docs' });
    expect(wrapper.attributes('type')).toBeUndefined();

    await wrapper.trigger('click');
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('removes link activation while disabled', async () => {
    const onClick = vi.fn();
    const wrapper = mount(CmButton, {
      props: { href: '/docs', disabled: true },
      attrs: { onClick },
      slots: { default: 'Documentation' },
    });

    expect((wrapper.element as Element).tagName).toBe('A');
    expect(wrapper.attributes()).toMatchObject({ role: 'link', 'aria-disabled': 'true' });
    expect(wrapper.attributes('href')).toBeUndefined();

    await wrapper.trigger('click');
    expect(onClick).not.toHaveBeenCalled();
  });

  it('keeps empty href values in button mode', () => {
    const wrapper = mount(CmButton, {
      props: { href: '' },
    });

    expect((wrapper.element as Element).tagName).toBe('BUTTON');
    expect(wrapper.attributes('type')).toBe('button');
  });

  it('preserves native button click behavior', () => {
    const enabledClick = vi.fn();
    const disabledClick = vi.fn();
    const enabled = mount(CmButton, { attrs: { onClick: enabledClick } });
    const disabled = mount(CmButton, {
      props: { disabled: true },
      attrs: { onClick: disabledClick },
    });

    (enabled.element as HTMLButtonElement).click();
    (disabled.element as HTMLButtonElement).click();

    expect(enabledClick).toHaveBeenCalledOnce();
    expect(disabledClick).not.toHaveBeenCalled();
  });

  it('diagnoses and safely normalizes invalid finite props', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const wrapper = mount(CmButton, {
      props: {
        variant: 'unknown' as never,
        size: 'huge' as never,
        type: 'invalid' as never,
      },
    });

    expect(wrapper.classes()).toEqual(['cm-button', 'cm-button--primary', 'cm-button--md']);
    expect(wrapper.attributes('type')).toBe('button');
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });
});
