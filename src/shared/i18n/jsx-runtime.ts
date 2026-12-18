import { jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { getLocalizedElement } from './intrinsic';

export { Fragment } from 'react/jsx-runtime';
export type { JSX } from 'react/jsx-runtime';

function localizedRuntime(runtime: typeof reactJsx): typeof reactJsx {
  return (type, props, key) => {
    const localized = getLocalizedElement(type, props);
    return localized ? runtime(localized, { elementType: type, elementProps: props }, key) : runtime(type, props, key);
  };
}

export const jsx = localizedRuntime(reactJsx);
export const jsxs = localizedRuntime(reactJsxs);
