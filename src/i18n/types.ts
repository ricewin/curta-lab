import type { ja } from './ja';

/** Supported UI languages. Add a code here, a dictionary file, and one
 *  registry entry in index.tsx to support another language. */
export type Locale = 'ja' | 'en';

/** Same shape as the Japanese dictionary, but every leaf is a plain
 *  string (the Japanese literals themselves are not required). */
export type Dictionary = {
  [K in keyof typeof ja]: {
    [P in keyof (typeof ja)[K]]: string;
  };
};

type Section = keyof Dictionary;

/** Dot-path keys such as 'header.modeCalc', checked at compile time. */
export type MessageKey = {
  [S in Section]: `${S}.${keyof Dictionary[S] & string}`;
}[Section];
