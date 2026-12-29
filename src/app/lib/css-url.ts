/** An address from a Maker as a CSS url(): quotes, backslashes and spaces are escaped so it cannot end the value. */
export const cssUrl = (src: string) => `url("${src.replace(/["\\\s]/g, encodeURIComponent)}")`;
