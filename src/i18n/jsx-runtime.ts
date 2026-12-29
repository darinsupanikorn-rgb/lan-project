import * as React from "react/jsx-runtime";
import { translateProps } from "./core";
import { currentTranslator } from "./current";

export type { JSX } from "react/jsx-runtime";
export const Fragment = React.Fragment;

type Jsx = typeof React.jsx;

const wrap =
  (make: Jsx): Jsx =>
  (type, props, key) => {
    const t = currentTranslator();
    return make(type, t ? translateProps(type, props as Record<string, unknown>, t) : props, key);
  };

export const jsx = wrap(React.jsx);
export const jsxs = wrap(React.jsxs);
