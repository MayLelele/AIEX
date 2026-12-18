import { unwrapMotionComponent } from 'motion/react';
import { createElement, Fragment, type ComponentType, type ReactNode } from 'react';
import { useLocaleStore } from './localeStore';
import { hasTranslation, translate } from './translate';

const textAttributes = ['title', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'alt'] as const;
type ElementProps = Record<string, unknown> & { children?: ReactNode };
type ElementType = string | typeof Fragment | ComponentType<ElementProps>;

// 只处理最终传给 DOM 的展示文本，保留属性值、组件参数和交易数据。
function hasLocalizedText(value: ReactNode): boolean {
  if (typeof value === 'string') return hasTranslation(value);
  return Array.isArray(value) && value.some(hasLocalizedText);
}

function LocalizedElement({ elementType, elementProps, staticChildren }: {
  elementType: ElementType; elementProps: ElementProps; staticChildren?: boolean;
}) {
  const locale = useLocaleStore((state) => state.locale);

  const result = { ...elementProps };
  const localizeChildren = (children: ReactNode): ReactNode => {
    if (typeof children === 'string') return translate(children, locale);
    return Array.isArray(children) ? children.map(localizeChildren) : children;
  };
  result.children = localizeChildren(result.children);
  for (const attribute of textAttributes) {
    const value = result[attribute];
    if (typeof value === 'string') result[attribute] = translate(value, locale);
  }
  // Preserve JSX's distinction between static siblings and dynamic, keyed lists.
  return staticChildren && Array.isArray(result.children)
    ? createElement(elementType, result, ...result.children)
    : createElement(elementType, result);
}

export function getLocalizedElement(type: unknown, value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const rendersText = typeof type === 'string' || type === Fragment
    || (typeof type === 'object' && type !== null && typeof unwrapMotionComponent(type as ComponentType) === 'string');
  if (!rendersText) return null;
  const props = value as ElementProps;
  if (props.translate === 'no') return null;
  const hasTextAttribute = textAttributes.some((attribute) => {
    const value = props[attribute];
    return typeof value === 'string' && hasTranslation(value);
  });
  return hasTextAttribute || hasLocalizedText(props.children) ? LocalizedElement : null;
}
