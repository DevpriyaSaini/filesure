/** Appends to a list in a map, creating it if needed. O(1), unlike rebuilding the list with a spread. */
export function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}
