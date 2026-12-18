import { jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import { getLocalizedElement } from './intrinsic';

export { Fragment } from 'react/jsx-dev-runtime';
export type { JSX } from 'react/jsx-dev-runtime';

export const jsxDEV: typeof reactJsxDEV = (type, props, key, staticChildren, source, self) => {
  const localized = getLocalizedElement(type, props);
  return localized
    ? reactJsxDEV(localized, { elementType: type, elementProps: props, staticChildren }, key, false, source, self)
    : reactJsxDEV(type, props, key, staticChildren, source, self);
};
