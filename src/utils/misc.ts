let counter = 0;

/** 生成稳定可读的 id(不依赖 Math.random,同一会话内唯一) */
export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}
