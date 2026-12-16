export const validFontTypes = ['ttf', 'otf', 'woff']; //, 'woff2'];
export const validFontTypesRe = new RegExp(
  `\\.(${validFontTypes.join('|')})`,
  'i'
);
export const invalidFontError =
  'Sorry, only TTF, OTF and WOFF files are supported.'; // and WOFF2
