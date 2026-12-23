import MarkdownIt = require('markdown-it');

declare namespace markdownItAttrs {
  type AllowedAttribute = string | RegExp;

  interface Options {
    leftDelimiter?: string;
    rightDelimiter?: string;
    allowedAttributes?: AllowedAttribute[];
    allowedAttributeValues?: AllowedAttribute[];
    fenceAttrsOnPre?: boolean;
    errorHandler?: (error: Error, patternName: string) => void;
  }
}

// @types/markdown-it 14 exposes different parser types for require and import.
type MarkdownItConstructor = typeof MarkdownIt |
  typeof import('markdown-it', { with: { 'resolution-mode': 'import' } }).default;

declare function markdownItAttrs(md: InstanceType<MarkdownItConstructor>, options?: markdownItAttrs.Options): void;

export = markdownItAttrs;
