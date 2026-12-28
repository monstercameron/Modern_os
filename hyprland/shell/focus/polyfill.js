// Qt's JavaScript engine lacks these; the prototype's code uses them.
const add = (on, name, value) => {
  if (!on[name]) Object.defineProperty(on, name, { value, writable: true, configurable: true });
};
add(Array.prototype, 'flat', function flat() {
  return [].concat(...this);
});
add(Array.prototype, 'flatMap', function flatMap(fn) {
  return [].concat(...this.map(fn));
});
add(Array.prototype, 'at', function at(i) {
  return this[i < 0 ? this.length + i : i];
});
add(Object, 'fromEntries', (entries) => {
  const out = {};
  for (const [key, value] of entries) out[key] = value;
  return out;
});
