/** A stand-in for an object of the Workers runtime: its methods work only when called on the object itself, as on Workers. */
export function native<T extends object>(methods: T): T {
  const self = {} as Record<string, unknown>;
  for (const [name, fn] of Object.entries(methods))
    self[name] = function (this: unknown, ...args: unknown[]) {
      if (this !== self) throw new TypeError("Illegal invocation: function called with incorrect `this` reference.");
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  return self as T;
}
